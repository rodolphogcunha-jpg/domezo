<?php
// EqLar · escala: transforma o modelo da semana em tarefas do dia
declare(strict_types=1);
if (!defined('EQLAR')) { http_response_code(404); exit; }

function activeTemplate(): int {
  $id = (int) setting('active_template', '0');
  if (!$id) $id = (int) val('SELECT MIN(id) FROM templates');
  return $id;
}

function weekdayOf(string $date): int { return (int) date('N', strtotime($date)); }

function occursOn(array $a, string $date): bool {
  $t = strtotime($date);
  if ((int) $a['weekday'] !== (int) date('N', $t)) return false;
  if ($a['freq'] === 'quinzenal') return ((int) date('W', $t)) % 2 === (int) $a['parity'];
  if ($a['freq'] === 'mensal') return (int) ceil(((int) date('j', $t)) / 7) === (int) $a['nth'];
  return true;
}

/** Atribuições do modelo ativo que acontecem nesta data (com dados da tarefa). */
function assignmentsOn(string $date, ?int $templateId = null): array {
  $tpl = $templateId ?? activeTemplate();
  $rows = all('SELECT a.*, t.title, t.minutes, t.room_id, t.kind, t.notes
    FROM assignments a JOIN tasks t ON t.id = a.task_id AND t.active = 1
    JOIN users u ON u.id = a.user_id AND u.active = 1
    JOIN rooms r ON r.id = t.room_id AND r.active = 1
    WHERE a.template_id = ? AND a.weekday = ?
      AND NOT EXISTS (SELECT 1 FROM assignment_skips s WHERE s.assignment_id = a.id AND s.date = ?)
    ORDER BY a.sort, a.id', [$tpl, weekdayOf($date), $date]);
  return array_values(array_filter($rows, fn($a) => occursOn($a, $date)));
}

/** Materializa as tarefas da escala para um dia passado ou de hoje. */
function ensureDay(string $date): void {
  if ($date > today()) return;
  if ($date < (string) setting('start_date', '2000-01-01')) return;
  $done = val('SELECT 1 FROM day_generated WHERE date = ?', [$date]);
  if ($done && $date < today()) return;
  $ins = db()->prepare('INSERT IGNORE INTO day_tasks (date, user_id, task_id, assignment_id, room_id, title, minutes, share_pct, source)
    VALUES (?,?,?,?,?,?,?,?,"escala")');
  foreach (assignmentsOn($date) as $a) {
    $ins->execute([$date, $a['user_id'], $a['task_id'], $a['id'], $a['room_id'], $a['title'], $a['minutes'], $a['share_pct']]);
  }
  q('INSERT INTO day_generated (date, at) VALUES (?, ?) ON DUPLICATE KEY UPDATE at = VALUES(at)', [$date, now()]);
}

/** Depois de mudar a escala, refaz as tarefas de hoje que ninguém tocou ainda. */
function refreshToday(): void {
  $d = today();
  if (!val('SELECT 1 FROM day_generated WHERE date = ?', [$d])) return;
  q('DELETE FROM day_tasks WHERE date = ? AND source = "escala" AND status = "pendente" AND done_at IS NULL', [$d]);
  ensureDay($d);
}

function dayTaskOut(array $r): array {
  return [
    'id' => (int) $r['id'], 'date' => $r['date'], 'user_id' => (int) $r['user_id'],
    'task_id' => $r['task_id'] !== null ? (int) $r['task_id'] : null,
    'assignment_id' => $r['assignment_id'] !== null ? (int) $r['assignment_id'] : null,
    'room_id' => $r['room_id'] !== null ? (int) $r['room_id'] : null, 'room' => $r['room'] ?? null,
    'title' => $r['title'], 'minutes' => (int) $r['minutes'], 'share_pct' => (int) $r['share_pct'],
    'eff_minutes' => (int) round($r['minutes'] * $r['share_pct'] / 100),
    'source' => $r['source'], 'status' => $r['status'], 'reason' => $r['reason'], 'reason_text' => $r['reason_text'],
    'done_at' => $r['done_at'], 'done_via' => $r['done_via'], 'manager_note' => $r['manager_note'],
    'reviewed_at' => $r['reviewed_at'], 'notes' => $r['task_notes'] ?? null, 'kind' => $r['kind'] ?? null,
    'reason_audio' => $r['reason_token'] ?? null,
    'virtual' => false,
  ];
}

/** Lista do dia: materializada até hoje, prevista depois de hoje. */
function dayList(string $date, ?int $userId = null): array {
  ensureDay($date);
  $p = [$date]; $w = '';
  if ($userId) { $w = ' AND d.user_id = ?'; $p[] = $userId; }
  $rows = all("SELECT d.*, r.name AS room, r.sort AS room_sort, t.notes AS task_notes, t.kind, rf.token AS reason_token
    FROM day_tasks d LEFT JOIN rooms r ON r.id = d.room_id LEFT JOIN tasks t ON t.id = d.task_id LEFT JOIN files rf ON rf.id = d.reason_file_id
    WHERE d.date = ? AND d.status <> 'realocada' $w ORDER BY r.sort, d.room_id, d.id", $p);
  $out = array_map('dayTaskOut', $rows);
  if ($date > today()) {
    foreach (assignmentsOn($date) as $a) {
      if ($userId && (int) $a['user_id'] !== $userId) continue;
      $room = one('SELECT name FROM rooms WHERE id = ?', [$a['room_id']]);
      $out[] = [
        'id' => null, 'date' => $date, 'user_id' => (int) $a['user_id'], 'task_id' => (int) $a['task_id'],
        'assignment_id' => (int) $a['id'], 'room_id' => (int) $a['room_id'], 'room' => $room['name'] ?? '',
        'title' => $a['title'], 'minutes' => (int) $a['minutes'], 'share_pct' => (int) $a['share_pct'],
        'eff_minutes' => (int) round($a['minutes'] * $a['share_pct'] / 100), 'source' => 'escala', 'status' => 'prevista',
        'reason' => null, 'reason_text' => null, 'done_at' => null, 'done_via' => null, 'manager_note' => null,
        'reviewed_at' => null, 'notes' => $a['notes'], 'kind' => $a['kind'], 'reason_audio' => null, 'virtual' => true,
      ];
    }
  }
  return $out;
}

/** Hora em que o dia fecha: depois disso o que está pendente conta como não marcado. */
function dayClosed(string $date): bool {
  if ($date < today()) return true;
  if ($date > today()) return false;
  return date('H:i') >= (setting('day_close', '21:00') ?: '21:00');
}

function nextWorkday(string $date, array $user): string {
  $days = array_map('intval', array_filter(explode(',', $user['workdays'] ?: '1,2,3,4,5')));
  $t = strtotime($date);
  for ($i = 1; $i <= 14; $i++) {
    $d = date('Y-m-d', strtotime("+$i day", $t));
    if (in_array((int) date('N', strtotime($d)), $days, true)) return $d;
  }
  return date('Y-m-d', strtotime('+1 day', $t));
}

/** Minutos previstos por pessoa num dia (para avisar quando passa do turno). */
function loadOn(string $date, int $userId): int {
  $sum = 0;
  foreach (dayList($date, $userId) as $t) if (!in_array($t['status'], ['realocada'], true)) $sum += $t['eff_minutes'];
  return $sum;
}
