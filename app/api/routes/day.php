<?php
// EqLar · tarefas do dia, NFC, conferência e recados
declare(strict_types=1);
if (!defined('EQLAR')) { http_response_code(404); exit; }

const REASONS = ['sem_tempo' => 'Sem tempo', 'faltou_produto' => 'Faltou produto', 'familia_em_casa' => 'Família no cômodo', 'quebrado' => 'Algo quebrado', 'outro' => 'Outro motivo'];

function dayTask(int $id): array {
  $t = one('SELECT d.*, r.name AS room FROM day_tasks d LEFT JOIN rooms r ON r.id = d.room_id WHERE d.id = ?', [$id]);
  if (!$t) fail(404, 'Tarefa não encontrada.');
  return $t;
}
function ownTask(int $id): array {
  $u = requireUser(); $t = dayTask($id);
  if ((int) $t['user_id'] !== (int) $u['id'] && !isManager($u)) fail(403, 'Essa tarefa é de outra pessoa.');
  if ($t['reviewed_at']) fail(409, 'A gestão já conferiu essa tarefa.');
  if ($t['date'] > today()) fail(409, 'Essa tarefa é de outro dia.');
  return $t;
}
function notesFor(string $date, ?int $userId): array {
  $p = [$date]; $w = '';
  if ($userId) { $w = ' AND (n.user_id IS NULL OR n.user_id = ?)'; $p[] = $userId; }
  return all("SELECT n.id, n.user_id, n.body, n.created_at, u.name AS author FROM notes n JOIN users u ON u.id = n.author_id
    WHERE n.date = ? $w ORDER BY n.id", $p);
}

/** Lista do dia de uma pessoa (a própria, ou qualquer uma para a gestão). */
$R['GET day'] = function () {
  $u = requireUser();
  $date = date_('date');
  $uid = isManager($u) ? (int_('user_id') ?: (int) $u['id']) : (int) $u['id'];
  $who = one('SELECT * FROM users WHERE id = ?', [$uid]) ?? fail(404, 'Pessoa não encontrada.');
  $tasks = dayList($date, $uid);
  $load = array_sum(array_map(fn($t) => $t['eff_minutes'], $tasks));
  return [
    'date' => $date, 'user' => publicUser($who), 'tasks' => $tasks, 'load' => $load, 'cap' => (int) $who['cap_minutes'],
    'closed' => dayClosed($date), 'notes' => notesFor($date, $uid), 'reasons' => REASONS,
    'punches' => all('SELECT kind, at, source FROM punches WHERE user_id = ? AND DATE(at) = ? AND voided = 0 ORDER BY at', [$uid, $date]),
  ];
};

$R['POST task_done'] = function () {
  $t = ownTask((int) int_('id'));
  $via = in('via') === 'nfc' ? 'nfc' : 'app';
  q('UPDATE day_tasks SET status = "feita", reason = NULL, reason_text = NULL, done_at = ?, done_via = ? WHERE id = ?', [now(), $via, $t['id']]);
};
$R['POST task_undo'] = function () {
  $t = ownTask((int) int_('id'));
  q('UPDATE day_tasks SET status = "pendente", reason = NULL, reason_text = NULL, reason_file_id = NULL, done_at = NULL, done_via = NULL WHERE id = ?', [$t['id']]);
};
$R['POST task_notdone'] = function () {
  $t = ownTask((int) int_('id'));
  $reason = (string) in('reason', '');
  if (!isset(REASONS[$reason])) fail(422, 'Escolha um motivo.');
  $text = str('text', 255);
  if ($reason === 'outro' && !$text) fail(422, 'Conte em poucas palavras o motivo.');
  q('UPDATE day_tasks SET status = "nao_feita", reason = ?, reason_text = ?, done_at = ?, done_via = "app" WHERE id = ?', [$reason, $text, now(), $t['id']]);
};

/** "Tudo feito": marca as pendentes do dia (ou só de um cômodo). */
$R['POST all_done'] = function () {
  $u = requireUser();
  $date = date_('date');
  if ($date > today()) fail(409, 'Ainda não é esse dia.');
  $room = int_('room_id');
  $via = in('via') === 'nfc' ? 'nfc' : 'app';
  ensureDay($date);
  $p = [now(), $via, $date, $u['id']]; $w = '';
  if ($room) { $w = ' AND room_id = ?'; $p[] = $room; }
  $n = q("UPDATE day_tasks SET status = 'feita', done_at = ?, done_via = ? WHERE date = ? AND user_id = ? AND status = 'pendente' $w", $p)->rowCount();
  return ['updated' => $n];
};

/** Etiqueta NFC ou QR de um cômodo: mostra o que é meu ali hoje e registra a passagem. */
$R['GET nfc'] = function () {
  $u = requireUser();
  $code = preg_replace('/[^a-z0-9]/', '', (string) in('code', ''));
  $room = one('SELECT id, name, area FROM rooms WHERE nfc_code = ? AND active = 1', [$code]) ?? fail(404, 'Etiqueta não reconhecida. Peça para a gestão conferir.');
  $date = today();
  $last = val('SELECT MAX(at) FROM room_visits WHERE room_id = ? AND user_id = ?', [$room['id'], $u['id']]);
  if (!$last || strtotime($last) < time() - 300) q('INSERT INTO room_visits (room_id, user_id, at) VALUES (?,?,?)', [$room['id'], $u['id'], now()]);
  $tasks = array_values(array_filter(dayList($date, (int) $u['id']), fn($t) => (int) $t['room_id'] === (int) $room['id']));
  $others = isManager($u) ? [] : array_values(array_filter(dayList($date), fn($t) => (int) $t['room_id'] === (int) $room['id'] && $t['user_id'] !== (int) $u['id']));
  return ['room' => $room, 'date' => $date, 'tasks' => $tasks, 'others' => count($others),
    'visits' => all('SELECT v.at, u.name FROM room_visits v JOIN users u ON u.id = v.user_id WHERE v.room_id = ? AND DATE(v.at) = ? ORDER BY v.at DESC LIMIT 6', [$room['id'], $date])];
};

/* ---------- gestão: painel do dia ---------- */
$R['GET panel'] = function () {
  requireManager();
  $date = date_('date');
  $closed = dayClosed($date);
  $tasks = dayList($date);
  $people = [];
  foreach (all('SELECT * FROM users WHERE active = 1 AND role = "colab" ORDER BY name') as $c) {
    $mine = array_values(array_filter($tasks, fn($t) => $t['user_id'] === (int) $c['id']));
    $total = count($mine);
    $ok = count(array_filter($mine, fn($t) => in_array($t['status'], ['feita', 'aprovada'], true)));
    $people[] = [
      'user' => publicUser($c), 'total' => $total, 'done' => $ok,
      'load' => array_sum(array_map(fn($t) => $t['eff_minutes'], $mine)), 'cap' => (int) $c['cap_minutes'],
      'punches' => all('SELECT kind, at, source FROM punches WHERE user_id = ? AND DATE(at) = ? AND voided = 0 ORDER BY at', [$c['id'], $date]),
      'works_today' => in_array(weekdayOf($date), array_map('intval', explode(',', $c['workdays'])), true),
    ];
  }
  // "sem tempo" repetido na semana
  $weekStart = date('Y-m-d', strtotime($date . ' -' . (weekdayOf($date) - 1) . ' days'));
  $repeat = [];
  foreach (all('SELECT user_id, COUNT(*) n FROM day_tasks WHERE date BETWEEN ? AND ? AND reason = "sem_tempo" GROUP BY user_id', [$weekStart, $date]) as $r) $repeat[(int) $r['user_id']] = (int) $r['n'];
  return ['date' => $date, 'closed' => $closed, 'tasks' => $tasks, 'people' => $people, 'no_time_week' => $repeat,
    'notes' => notesFor($date, null), 'tomorrow_notes' => notesFor(date('Y-m-d', strtotime($date . ' +1 day')), null), 'reasons' => REASONS];
};

/** Conferência: aprovar, devolver com anotação, realocar ou chamar para conversar. */
$R['POST review'] = function () {
  $m = requireManager();
  $t = dayTask((int) int_('id'));
  $action = (string) in('action', '');
  $note = str('note', 500);
  switch ($action) {
    case 'aprovar':
      q('UPDATE day_tasks SET status = "aprovada", reviewed_by = ?, reviewed_at = ?, manager_note = COALESCE(?, manager_note) WHERE id = ?', [$m['id'], now(), $note, $t['id']]);
      break;
    case 'devolver':
      if (!$note) fail(422, 'Escreva o que precisa ser refeito. A anotação é obrigatória.');
      $who = one('SELECT * FROM users WHERE id = ?', [$t['user_id']]);
      $to = in('to_date') ? date_('to_date') : nextWorkday(max($t['date'], today()), $who);
      q('UPDATE day_tasks SET status = "devolvida", manager_note = ?, reviewed_by = ?, reviewed_at = ? WHERE id = ?', [$note, $m['id'], now(), $t['id']]);
      q('INSERT INTO day_tasks (date, user_id, task_id, room_id, title, minutes, share_pct, source, from_id, manager_note, created_by) VALUES (?,?,?,?,?,?,?,"devolvida",?,?,?)',
        [$to, $t['user_id'], $t['task_id'], $t['room_id'], $t['title'], $t['minutes'], $t['share_pct'], $t['id'], $note, $m['id']]);
      return ['to_date' => $to, 'new_id' => lastId(), 'load' => loadOn($to, (int) $t['user_id'])];
    case 'realocar':
      $to = date_('to_date');
      $uid = int_('to_user') ?: (int) $t['user_id'];
      if (!one('SELECT id FROM users WHERE id = ? AND active = 1', [$uid])) fail(422, 'Escolha para quem vai a tarefa.');
      if ($t['status'] === 'pendente' && $t['date'] >= today()) {
        q('UPDATE day_tasks SET status = "realocada", reviewed_by = ?, reviewed_at = ?, manager_note = ? WHERE id = ?', [$m['id'], now(), $note, $t['id']]);
      } else {
        q('UPDATE day_tasks SET reviewed_by = ?, reviewed_at = ?, manager_note = COALESCE(?, manager_note) WHERE id = ?', [$m['id'], now(), $note ? "Realocada: $note" : 'Realocada', $t['id']]);
      }
      q('INSERT INTO day_tasks (date, user_id, task_id, room_id, title, minutes, share_pct, source, from_id, manager_note, created_by) VALUES (?,?,?,?,?,?,?,"realocada",?,?,?)',
        [$to, $uid, $t['task_id'], $t['room_id'], $t['title'], $t['minutes'], $t['share_pct'], $t['id'], $note, $m['id']]);
      return ['to_date' => $to, 'new_id' => lastId(), 'load' => loadOn($to, $uid)];
    case 'chamar':
      $thread = dmThread((int) $m['id'], (int) $t['user_id']);
      $text = 'Me chama para conversarmos sobre "' . $t['title'] . '"' . ($t['room'] ? ' (' . $t['room'] . ')' : '') . '.' . ($note ? " $note" : '');
      q('INSERT INTO messages (thread, sender_id, kind, body, day_task_id, created_at) VALUES (?,?,"texto",?,?,?)', [$thread, $m['id'], $text, $t['id'], now()]);
      q('UPDATE day_tasks SET manager_note = COALESCE(?, manager_note) WHERE id = ?', [$note ?: 'Gestão pediu para conversar', $t['id']]);
      return ['thread' => $thread];
    case 'reabrir':
      q('UPDATE day_tasks SET reviewed_by = NULL, reviewed_at = NULL, status = IF(status IN ("aprovada"), "feita", status) WHERE id = ?', [$t['id']]);
      break;
    default: fail(422, 'Ação desconhecida.');
  }
};

$R['POST approve_all'] = function () {
  $m = requireManager();
  $date = date_('date');
  $n = q('UPDATE day_tasks SET status = "aprovada", reviewed_by = ?, reviewed_at = ? WHERE date = ? AND status = "feita" AND reviewed_at IS NULL', [$m['id'], now(), $date])->rowCount();
  return ['approved' => $n];
};

/** Tarefa avulsa (esporádica ou extra) para uma pessoa num dia. */
$R['POST extra_task'] = function () {
  $m = requireManager();
  $date = date_('date');
  $uid = (int) int_('user_id');
  $who = one('SELECT * FROM users WHERE id = ? AND active = 1', [$uid]) ?? fail(422, 'Escolha para quem é a tarefa.');
  $title = str('title', 120, true);
  $min = max(5, min(600, (int) int_('minutes', 30)));
  $room = int_('room_id');
  if ($room && !one('SELECT id FROM rooms WHERE id = ?', [$room])) $room = null;
  $before = loadOn($date, $uid);
  if (in('check_only')) return ['load' => $before, 'cap' => (int) $who['cap_minutes'], 'after' => $before + $min];
  q('INSERT INTO day_tasks (date, user_id, room_id, title, minutes, source, manager_note, created_by) VALUES (?,?,?,?,?,"extra",?,?)',
    [$date, $uid, $room, $title, $min, str('note', 500), $m['id']]);
  $id = lastId();
  return ['id' => $id, 'load' => $before + $min, 'cap' => (int) $who['cap_minutes']];
};

$R['POST task_remove'] = function () {
  requireManager();
  $t = dayTask((int) int_('id'));
  if ($t['source'] === 'escala') {
    if ($t['assignment_id']) q('INSERT IGNORE INTO assignment_skips (assignment_id, date) VALUES (?, ?)', [$t['assignment_id'], $t['date']]);
  }
  q('DELETE FROM day_tasks WHERE id = ?', [$t['id']]);
};

/** Pular uma tarefa da escala num dia (ex.: a periódica que não cabe nesta quarta). */
$R['POST skip'] = function () {
  requireManager();
  $aid = (int) int_('assignment_id');
  $date = date_('date');
  if (in('on', true)) {
    q('INSERT IGNORE INTO assignment_skips (assignment_id, date) VALUES (?, ?)', [$aid, $date]);
    q('DELETE FROM day_tasks WHERE assignment_id = ? AND date = ? AND status = "pendente" AND done_at IS NULL', [$aid, $date]);
  } else {
    q('DELETE FROM assignment_skips WHERE assignment_id = ? AND date = ?', [$aid, $date]);
    if ($date <= today()) { q('DELETE FROM day_generated WHERE date = ?', [$date]); ensureDay($date); }
  }
};

/* ---------- recados ---------- */
$R['POST note'] = function () {
  $m = requireManager();
  $date = date_('date');
  $uid = int_('user_id') ?: null;
  q('INSERT INTO notes (user_id, date, body, author_id) VALUES (?,?,?,?)', [$uid, $date, str('body', 500, true), $m['id']]);
  return ['id' => lastId()];
};
$R['POST note_remove'] = function () { requireManager(); q('DELETE FROM notes WHERE id = ?', [(int) int_('id')]); };
