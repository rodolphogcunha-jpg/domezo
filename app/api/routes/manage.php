<?php
// EqLar · cômodos, tarefas, escala, modelos de semana, equipe, ajustes e histórico
declare(strict_types=1);
if (!defined('EQLAR')) { http_response_code(404); exit; }

const WEEKDAYS = [1 => 'segunda', 2 => 'terça', 3 => 'quarta', 4 => 'quinta', 5 => 'sexta', 6 => 'sábado', 7 => 'domingo'];

function roomRow(int $id): ?array { return one('SELECT * FROM rooms WHERE id = ?', [$id]); }
function taskRow(int $id): ?array { return one('SELECT * FROM tasks WHERE id = ?', [$id]); }
function asgRow(int $id): ?array { return one('SELECT * FROM assignments WHERE id = ?', [$id]); }
function userName(int $id): string { return (string) val('SELECT name FROM users WHERE id = ?', [$id]); }

$R['GET catalog'] = function () {
  requireManager();
  $tpl = (int) (int_('template_id') ?: activeTemplate());
  return [
    'template_id' => $tpl, 'active_template' => activeTemplate(),
    'templates' => all('SELECT t.id, t.name, (SELECT COUNT(*) FROM assignments a WHERE a.template_id = t.id) AS n FROM templates t ORDER BY t.id'),
    'rooms' => all('SELECT id, name, area, sort, nfc_code FROM rooms WHERE active = 1 ORDER BY sort, id'),
    'tasks' => all('SELECT id, room_id, title, minutes, kind, notes FROM tasks WHERE active = 1 ORDER BY room_id, title'),
    'assignments' => all('SELECT a.id, a.task_id, a.user_id, a.weekday, a.freq, a.parity, a.nth, a.share_pct, a.sort FROM assignments a
      JOIN tasks t ON t.id = a.task_id AND t.active = 1 WHERE a.template_id = ? ORDER BY a.weekday, a.sort, a.id', [$tpl]),
  ];
};

/* ---------- cômodos ---------- */
$R['POST room_save'] = function () {
  requireManager();
  $id = int_('id');
  $name = str('name', 80, true); $area = str('area', 40) ?? '1º andar';
  if ($id) {
    $before = roomRow($id) ?? fail(404, 'Cômodo não encontrado.');
    q('UPDATE rooms SET name = ?, area = ? WHERE id = ?', [$name, $area, $id]);
    logChange('room', $id, 'editar', "Cômodo \"{$before['name']}\" editado" . ($before['name'] !== $name ? " para \"$name\"" : ''), $before, roomRow($id));
  } else {
    $sort = (int) val('SELECT COALESCE(MAX(sort), 0) + 10 FROM rooms');
    q('INSERT INTO rooms (name, area, sort, nfc_code) VALUES (?,?,?,?)', [$name, $area, $sort, randCode()]);
    $id = lastId();
    logChange('room', $id, 'criar', "Cômodo \"$name\" criado", null, roomRow($id));
  }
  return ['id' => $id];
};
$R['POST room_remove'] = function () {
  requireManager();
  $id = (int) int_('id');
  $before = roomRow($id) ?? fail(404, 'Cômodo não encontrado.');
  if ((int) val('SELECT COUNT(*) FROM tasks WHERE room_id = ? AND active = 1', [$id])) fail(409, 'Mova ou remova as tarefas deste cômodo antes.');
  q('UPDATE rooms SET active = 0 WHERE id = ?', [$id]);
  logChange('room', $id, 'remover', "Cômodo \"{$before['name']}\" removido", $before, roomRow($id));
};
$R['POST room_order'] = function () {
  requireManager();
  $ids = (array) in('ids', []);
  foreach (array_values($ids) as $i => $id) q('UPDATE rooms SET sort = ? WHERE id = ?', [($i + 1) * 10, (int) $id]);
};
$R['POST room_newcode'] = function () {
  requireManager();
  $id = (int) int_('id');
  q('UPDATE rooms SET nfc_code = ? WHERE id = ?', [randCode(), $id]);
  return ['nfc_code' => val('SELECT nfc_code FROM rooms WHERE id = ?', [$id])];
};

/* ---------- tarefas ---------- */
$R['POST task_save'] = function () {
  requireManager();
  $id = int_('id');
  $room = (int) int_('room_id');
  if (!roomRow($room)) fail(422, 'Escolha o cômodo.');
  $title = str('title', 120, true);
  $min = max(5, min(600, (int) int_('minutes', 30)));
  $kind = in_array(in('kind'), ['regular', 'periodica', 'esporadica', 'parcial'], true) ? in('kind') : 'regular';
  $notes = str('notes', 2000);
  if ($id) {
    $before = taskRow($id) ?? fail(404, 'Tarefa não encontrada.');
    q('UPDATE tasks SET room_id = ?, title = ?, minutes = ?, kind = ?, notes = ? WHERE id = ?', [$room, $title, $min, $kind, $notes, $id]);
    $what = [];
    if ($before['title'] !== $title) $what[] = "nome para \"$title\"";
    if ((int) $before['minutes'] !== $min) $what[] = 'tempo de ' . fmtMin((int) $before['minutes']) . ' para ' . fmtMin($min);
    if ((int) $before['room_id'] !== $room) $what[] = 'cômodo';
    logChange('task', $id, 'editar', "\"{$before['title']}\": " . ($what ? implode(', ', $what) : 'detalhes editados'), $before, taskRow($id));
  } else {
    q('INSERT INTO tasks (room_id, title, minutes, kind, notes) VALUES (?,?,?,?,?)', [$room, $title, $min, $kind, $notes]);
    $id = lastId();
    logChange('task', $id, 'criar', "Tarefa \"$title\" criada (" . fmtMin($min) . ')', null, taskRow($id));
  }
  // atualiza o que ainda está pendente hoje com o novo nome e tempo
  q('UPDATE day_tasks SET title = ?, minutes = ?, room_id = ? WHERE task_id = ? AND date >= ? AND status = "pendente"', [$title, $min, $room, $id, today()]);
  return ['id' => $id];
};
$R['POST task_delete'] = function () {
  requireManager();
  $id = (int) int_('id');
  $before = taskRow($id) ?? fail(404, 'Tarefa não encontrada.');
  q('UPDATE tasks SET active = 0 WHERE id = ?', [$id]);
  logChange('task', $id, 'remover', "Tarefa \"{$before['title']}\" removida", $before, taskRow($id));
  refreshToday();
};

/* ---------- escala ---------- */
function describeAsg(array $a): string {
  $t = taskRow((int) $a['task_id']);
  $f = $a['freq'] === 'semanal' ? '' : ($a['freq'] === 'quinzenal' ? ', quinzenal' : ", mensal ({$a['nth']}ª)");
  $s = (int) $a['share_pct'] < 100 ? ", {$a['share_pct']}%" : '';
  return '"' . ($t['title'] ?? '?') . '" de ' . userName((int) $a['user_id']) . ' na ' . WEEKDAYS[(int) $a['weekday']] . $f . $s;
}

$R['POST assign_save'] = function () {
  requireManager();
  $id = int_('id');
  $task = (int) int_('task_id');
  if (!taskRow($task)) fail(422, 'Escolha a tarefa.');
  $uid = (int) int_('user_id');
  if (!one('SELECT id FROM users WHERE id = ? AND active = 1', [$uid])) fail(422, 'Escolha a pessoa.');
  $wd = (int) int_('weekday');
  if ($wd < 1 || $wd > 7) fail(422, 'Escolha o dia da semana.');
  $freq = in_array(in('freq'), ['semanal', 'quinzenal', 'mensal'], true) ? in('freq') : 'semanal';
  $parity = in('parity') !== null ? ((int) in('parity')) % 2 : ((int) date('W')) % 2;
  $nth = max(1, min(4, (int) int_('nth', 1)));
  $share = max(5, min(100, (int) int_('share_pct', 100)));
  $tpl = (int) (int_('template_id') ?: activeTemplate());
  if ($id) {
    $before = asgRow($id) ?? fail(404, 'Escala não encontrada.');
    q('UPDATE assignments SET task_id = ?, user_id = ?, weekday = ?, freq = ?, parity = ?, nth = ?, share_pct = ? WHERE id = ?', [$task, $uid, $wd, $freq, $parity, $nth, $share, $id]);
    $after = asgRow($id);
    $msg = ((int) $before['user_id'] !== $uid || (int) $before['weekday'] !== $wd)
      ? 'Movida: ' . describeAsg($before) . ' para ' . userName($uid) . ' na ' . WEEKDAYS[$wd]
      : 'Escala editada: ' . describeAsg($after);
    logChange('assignment', $id, 'editar', $msg, $before, $after);
  } else {
    $sort = (int) val('SELECT COALESCE(MAX(sort), 0) + 1 FROM assignments WHERE template_id = ? AND weekday = ?', [$tpl, $wd]);
    q('INSERT INTO assignments (template_id, task_id, user_id, weekday, freq, parity, nth, share_pct, sort) VALUES (?,?,?,?,?,?,?,?,?)', [$tpl, $task, $uid, $wd, $freq, $parity, $nth, $share, $sort]);
    $id = lastId();
    logChange('assignment', $id, 'criar', 'Na escala: ' . describeAsg(asgRow($id)), null, asgRow($id));
  }
  if ($tpl === activeTemplate()) refreshToday();
  return ['id' => $id];
};
$R['POST assign_remove'] = function () {
  requireManager();
  $id = (int) int_('id');
  $before = asgRow($id) ?? fail(404, 'Escala não encontrada.');
  q('DELETE FROM assignments WHERE id = ?', [$id]);
  logChange('assignment', $id, 'remover', 'Saiu da escala: ' . describeAsg($before), $before, null);
  if ((int) $before['template_id'] === activeTemplate()) refreshToday();
};

/** Semana com datas reais: o que cada pessoa tem em cada dia e se cabe no turno. */
$R['GET week'] = function () {
  requireManager();
  $start = date_('start');
  $start = date('Y-m-d', strtotime($start . ' -' . (weekdayOf($start) - 1) . ' days'));
  $team = all('SELECT * FROM users WHERE active = 1 AND role = "colab" ORDER BY name');
  $days = [];
  for ($i = 0; $i < 7; $i++) {
    $d = date('Y-m-d', strtotime("$start +$i day"));
    $list = dayList($d);
    $per = [];
    foreach ($team as $c) {
      $mine = array_values(array_filter($list, fn($t) => $t['user_id'] === (int) $c['id']));
      $per[(int) $c['id']] = ['tasks' => $mine, 'load' => array_sum(array_map(fn($t) => $t['eff_minutes'], $mine)), 'cap' => (int) $c['cap_minutes']];
    }
    $days[] = ['date' => $d, 'weekday' => $i + 1, 'per' => $per];
  }
  return ['start' => $start, 'today' => today(), 'days' => $days, 'team' => array_map('publicUser', $team)];
};

/* ---------- modelos de semana ---------- */
$R['POST template_save'] = function () {
  requireManager();
  $id = int_('id');
  $name = str('name', 80, true);
  if ($id) { q('UPDATE templates SET name = ? WHERE id = ?', [$name, $id]); return ['id' => $id]; }
  q('INSERT INTO templates (name) VALUES (?)', [$name]);
  $new = lastId();
  $from = int_('copy_from');
  if ($from) q('INSERT INTO assignments (template_id, task_id, user_id, weekday, freq, parity, nth, share_pct, sort)
    SELECT ?, task_id, user_id, weekday, freq, parity, nth, share_pct, sort FROM assignments WHERE template_id = ?', [$new, $from]);
  return ['id' => $new];
};
$R['POST template_activate'] = function () {
  requireManager();
  $id = (int) int_('id');
  if (!val('SELECT id FROM templates WHERE id = ?', [$id])) fail(404, 'Modelo não encontrado.');
  setSetting('active_template', (string) $id);
  refreshToday();
};
$R['POST template_remove'] = function () {
  requireManager();
  $id = (int) int_('id');
  if ($id === activeTemplate()) fail(409, 'Esse é o modelo em uso. Ative outro antes de remover.');
  q('DELETE FROM assignments WHERE template_id = ?', [$id]);
  q('DELETE FROM templates WHERE id = ?', [$id]);
};

/* ---------- equipe ---------- */
$R['GET users'] = function () {
  requireManager();
  return ['users' => array_map('publicUser', all('SELECT * FROM users ORDER BY active DESC, role = "colab" DESC, name'))];
};
$R['POST user_save'] = function () {
  $m = requireManager();
  $id = int_('id');
  $name = str('name', 80, true);
  $login = mb_strtolower((string) str('login', 40, true));
  if (!preg_match('/^[a-z0-9._-]{3,40}$/', $login)) fail(422, 'O usuário pode ter letras sem acento, números, ponto e traço (mínimo 3).');
  $role = in_array(in('role'), ['gestao', 'colab'], true) ? in('role') : 'colab';
  if ($id && val('SELECT role FROM users WHERE id = ?', [$id]) === 'admin') $role = 'admin';
  if ($role === 'admin' && $m['role'] !== 'admin') fail(403, 'Só o administrador edita esse acesso.');
  $color = preg_match('/^#[0-9a-fA-F]{6}$/', (string) in('color')) ? in('color') : '#4E5BA6';
  $ss = preg_match('/^\d{2}:\d{2}$/', (string) in('shift_start')) ? in('shift_start') : null;
  $se = preg_match('/^\d{2}:\d{2}$/', (string) in('shift_end')) ? in('shift_end') : null;
  $cap = max(30, min(720, (int) int_('cap_minutes', 420)));
  $wd = implode(',', array_values(array_unique(array_filter(array_map('intval', (array) in('workdays', [1, 2, 3, 4, 5])), fn($d) => $d >= 1 && $d <= 7))));
  $active = in('active', 1) ? 1 : 0;
  if ($id && (int) $id === (int) $m['id'] && !$active) fail(409, 'Você não pode desativar o próprio acesso.');
  $dup = val('SELECT id FROM users WHERE login = ? AND id <> ?', [$login, (int) $id]);
  if ($dup) fail(409, 'Esse usuário já existe. Escolha outro.');
  $temp = null;
  if ($id) {
    q('UPDATE users SET name = ?, login = ?, role = ?, color = ?, shift_start = ?, shift_end = ?, cap_minutes = ?, workdays = ?, active = ? WHERE id = ?',
      [$name, $login, $role, $color, $ss, $se, $cap, $wd, $active, $id]);
  } else {
    $temp = randCode(8);
    q('INSERT INTO users (name, login, pass_hash, must_change, role, color, shift_start, shift_end, cap_minutes, workdays) VALUES (?,?,?,1,?,?,?,?,?,?)',
      [$name, $login, password_hash($temp, PASSWORD_DEFAULT), $role, $color, $ss, $se, $cap, $wd]);
    $id = lastId();
  }
  if ($active === 0) refreshToday();
  return ['id' => (int) $id, 'temp_password' => $temp];
};
$R['POST user_reset'] = function () {
  $m = requireManager();
  $id = (int) int_('id');
  $u = one('SELECT * FROM users WHERE id = ?', [$id]) ?? fail(404, 'Pessoa não encontrada.');
  if ($u['role'] === 'admin' && $m['role'] !== 'admin') fail(403, 'Só o administrador pode trocar essa senha.');
  $temp = randCode(8);
  q('UPDATE users SET pass_hash = ?, must_change = 1 WHERE id = ?', [password_hash($temp, PASSWORD_DEFAULT), $id]);
  q('DELETE FROM devices WHERE user_id = ?', [$id]); // senha nova: os celulares precisam entrar de novo
  return ['temp_password' => $temp];
};

/* ---------- ajustes da casa ---------- */
$R['POST settings_save'] = function () {
  requireManager();
  if (in('house_name') !== null) setSetting('house_name', str('house_name', 80) ?? 'Casa');
  if (in('lat') !== null && in('lng') !== null) {
    $lat = (float) in('lat'); $lng = (float) in('lng');
    if (abs($lat) > 90 || abs($lng) > 180) fail(422, 'Posição inválida.');
    setSetting('lat', (string) round($lat, 7)); setSetting('lng', (string) round($lng, 7));
  }
  if (in('radius') !== null) setSetting('radius', (string) max(30, min(1000, (int) in('radius'))));
  if (in('day_close') !== null && preg_match('/^\d{2}:\d{2}$/', (string) in('day_close'))) setSetting('day_close', (string) in('day_close'));
};

/* ---------- histórico e desfazer ---------- */
$R['GET history'] = function () {
  requireManager();
  return ['items' => all('SELECT c.id, c.entity, c.action, c.summary, c.undone, c.at, u.name AS who FROM change_log c JOIN users u ON u.id = c.user_id ORDER BY c.id DESC LIMIT 150')];
};
$R['POST undo'] = function () {
  requireManager();
  $c = one('SELECT * FROM change_log WHERE id = ?', [(int) int_('id')]) ?? fail(404, 'Mudança não encontrada.');
  if ($c['undone']) fail(409, 'Essa mudança já foi desfeita.');
  $table = ['room' => 'rooms', 'task' => 'tasks', 'assignment' => 'assignments'][$c['entity']];
  $before = $c['before_json'] ? json_decode($c['before_json'], true) : null;
  $id = (int) $c['entity_id'];
  db()->beginTransaction();
  try {
    if ($c['action'] === 'criar') {
      if ($c['entity'] === 'assignment') q('DELETE FROM assignments WHERE id = ?', [$id]);
      else q("UPDATE $table SET active = 0 WHERE id = ?", [$id]);
    } elseif ($before) {
      $cols = array_keys($before);
      foreach ($cols as $col) if (!preg_match('/^[a-z_]+$/', $col)) fail(500, 'Histórico inválido.');
      if (val("SELECT id FROM $table WHERE id = ?", [$id])) {
        $set = implode(', ', array_map(fn($k) => "`$k` = ?", array_filter($cols, fn($k) => $k !== 'id')));
        q("UPDATE $table SET $set WHERE id = ?", [...array_values(array_filter($before, fn($k) => $k !== 'id', ARRAY_FILTER_USE_KEY)), $id]);
      } else {
        $place = implode(', ', array_fill(0, count($cols), '?'));
        q("INSERT INTO $table (`" . implode('`, `', $cols) . "`) VALUES ($place)", array_values($before));
      }
    }
    q('UPDATE change_log SET undone = 1 WHERE id = ?', [$c['id']]);
    db()->commit();
  } catch (Throwable $e) { db()->rollBack(); throw $e; }
  refreshToday();
};

/** Senha que trava as etiquetas NFC contra regravação. Criada uma vez, igual para todas. */
$R['GET nfc_secret'] = function () {
  requireManager();
  $p = setting('nfc_pwd');
  if (!$p || !preg_match('/^[0-9a-f]{8}$/', $p)) { $p = bin2hex(random_bytes(4)); setSetting('nfc_pwd', $p); }
  return ['pwd' => $p, 'url_base' => (empty($_SERVER['HTTPS']) ? 'http' : 'https') . '://' . $_SERVER['HTTP_HOST'] . cfg()['cookie_path'] . '#/t/'];
};

