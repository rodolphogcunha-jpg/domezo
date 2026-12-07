<?php
// EqLar · conversa da casa: grupo e conversas diretas, com texto, áudio e foto
declare(strict_types=1);
if (!defined('EQLAR')) { http_response_code(404); exit; }

function dmThread(int $a, int $b): string { return 'dm:' . min($a, $b) . '-' . max($a, $b); }
function canSee(string $thread, int $uid): bool {
  if ($thread === 'grupo') return true;
  if (preg_match('/^dm:(\d+)-(\d+)$/', $thread, $m)) return (int) $m[1] === $uid || (int) $m[2] === $uid;
  return false;
}
function threadOrFail(int $uid): string {
  $t = (string) in('thread', '');
  if (!canSee($t, $uid)) fail(403, 'Conversa não encontrada.');
  return $t;
}
function msgOut(array $m): array {
  return ['id' => (int) $m['id'], 'thread' => $m['thread'], 'sender_id' => (int) $m['sender_id'], 'sender' => $m['sender'] ?? null,
    'kind' => $m['kind'], 'body' => $m['body'], 'file' => $m['token'] ?? null, 'mime' => $m['mime'] ?? null,
    'day_task_id' => $m['day_task_id'] !== null ? (int) $m['day_task_id'] : null, 'at' => $m['created_at']];
}

/** Recebe foto ou áudio enviado e guarda fora da pasta pública. Devolve [id do arquivo, tipo]. */
function storeUpload(array $u): array {
  $f = $_FILES['file'] ?? null;
  if (!$f || $f['error'] !== UPLOAD_ERR_OK) fail(422, 'O arquivo não chegou. Tente de novo.');
  if ($f['size'] > 12 * 1024 * 1024) fail(413, 'Arquivo grande demais (máximo 12 MB).');
  $mime = (new finfo(FILEINFO_MIME_TYPE))->file($f['tmp_name']) ?: '';
  $ok = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp', 'audio/webm' => 'webm', 'video/webm' => 'webm',
    'audio/ogg' => 'ogg', 'audio/mp4' => 'm4a', 'video/mp4' => 'm4a', 'audio/mpeg' => 'mp3', 'audio/x-m4a' => 'm4a', 'audio/aac' => 'aac'];
  if (!isset($ok[$mime])) fail(415, 'Formato não aceito. Envie foto ou áudio.');
  $kind = str_starts_with($mime, 'image/') ? 'foto' : 'audio';
  if ($kind === 'audio' && str_starts_with($mime, 'video/')) $mime = 'audio/' . ($ok[$mime] === 'webm' ? 'webm' : 'mp4');
  $token = bin2hex(random_bytes(16));
  $dir = __DIR__ . '/../storage/' . date('Y-m');
  if (!is_dir($dir)) mkdir($dir, 0750, true);
  $rel = date('Y-m') . "/$token." . $ok[$mime];
  if (!move_uploaded_file($f['tmp_name'], __DIR__ . '/../storage/' . $rel)) fail(500, 'Não foi possível salvar o arquivo.');
  q('INSERT INTO files (token, path, mime, size, owner_id) VALUES (?,?,?,?,?)', [$token, $rel, $mime, (int) $f['size'], $u['id']]);
  return [lastId(), $kind];
}

$R['GET threads'] = function () {
  $u = requireUser(); $uid = (int) $u['id'];
  $people = all('SELECT id, name, role, color, shift_start, shift_end, last_seen FROM users WHERE active = 1 AND id <> ? ORDER BY role = "colab", name', [$uid]);
  $keys = array_merge(['grupo'], array_map(fn($p) => dmThread($uid, (int) $p['id']), $people));
  $reads = [];
  foreach (all('SELECT thread, last_id FROM message_reads WHERE user_id = ?', [$uid]) as $r) $reads[$r['thread']] = (int) $r['last_id'];
  $out = [];
  foreach ($keys as $i => $k) {
    $last = one('SELECT m.*, u.name AS sender FROM messages m JOIN users u ON u.id = m.sender_id WHERE thread = ? ORDER BY m.id DESC LIMIT 1', [$k]);
    $unread = (int) val('SELECT COUNT(*) FROM messages WHERE thread = ? AND id > ? AND sender_id <> ?', [$k, $reads[$k] ?? 0, $uid]);
    $p = $i ? $people[$i - 1] : null;
    $out[] = ['thread' => $k, 'title' => $p ? $p['name'] : 'Grupo da casa', 'color' => $p['color'] ?? '#1D2A2E',
      'person' => $p ? ['id' => (int) $p['id'], 'role' => $p['role'], 'shift_start' => $p['shift_start'] ? substr($p['shift_start'], 0, 5) : null,
        'shift_end' => $p['shift_end'] ? substr($p['shift_end'], 0, 5) : null, 'online' => $p['last_seen'] && strtotime($p['last_seen']) > time() - 120] : null,
      'last' => $last ? msgOut($last) : null, 'unread' => $unread];
  }
  usort($out, fn($a, $b) => ($b['thread'] === 'grupo') <=> ($a['thread'] === 'grupo') ?: strcmp($b['last']['at'] ?? '', $a['last']['at'] ?? ''));
  return ['threads' => $out, 'unread' => array_sum(array_column($out, 'unread'))];
};

$R['GET unread'] = function () {
  $u = requireUser(); $uid = (int) $u['id'];
  $n = (int) val("SELECT COUNT(*) FROM messages m LEFT JOIN message_reads r ON r.user_id = ? AND r.thread = m.thread
    WHERE m.sender_id <> ? AND m.id > COALESCE(r.last_id, 0) AND (m.thread = 'grupo' OR m.thread LIKE ? OR m.thread LIKE ?)",
    [$uid, $uid, "dm:$uid-%", "dm:%-$uid"]);
  return ['unread' => $n];
};

$R['GET messages'] = function () {
  $u = requireUser(); $uid = (int) $u['id'];
  $t = threadOrFail($uid);
  $after = (int) int_('after', 0);
  $rows = $after
    ? all('SELECT m.*, u.name AS sender, f.token, f.mime FROM messages m JOIN users u ON u.id = m.sender_id LEFT JOIN files f ON f.id = m.file_id WHERE m.thread = ? AND m.id > ? ORDER BY m.id LIMIT 200', [$t, $after])
    : array_reverse(all('SELECT m.*, u.name AS sender, f.token, f.mime FROM messages m JOIN users u ON u.id = m.sender_id LEFT JOIN files f ON f.id = m.file_id WHERE m.thread = ? ORDER BY m.id DESC LIMIT 80', [$t]));
  if ($rows) {
    $max = (int) end($rows)['id'];
    q('INSERT INTO message_reads (user_id, thread, last_id) VALUES (?,?,?) ON DUPLICATE KEY UPDATE last_id = GREATEST(last_id, VALUES(last_id))', [$uid, $t, $max]);
  }
  return ['messages' => array_map('msgOut', $rows)];
};

$R['POST message'] = function () {
  $u = requireUser();
  $t = threadOrFail((int) $u['id']);
  $body = str('body', 2000, true);
  q('INSERT INTO messages (thread, sender_id, kind, body, created_at) VALUES (?,?,"texto",?,?)', [$t, $u['id'], $body, now()]);
  return ['id' => lastId()];
};

/** Áudio ou foto: o arquivo fica fora da pasta pública e só é entregue a quem participa da conversa. */
$R['POST upload'] = function () {
  $u = requireUser();
  $t = threadOrFail((int) $u['id']);
  [$fid, $kind] = storeUpload($u);
  $caption = isset($_POST['body']) ? mb_substr(trim((string) $_POST['body']), 0, 500) : null;
  q('INSERT INTO messages (thread, sender_id, kind, body, file_id, created_at) VALUES (?,?,?,?,?,?)', [$t, $u['id'], $kind, $caption ?: null, $fid, now()]);
  return ['id' => lastId()];
};

$R['GET file'] = function () {
  $u = requireUser();
  $token = preg_replace('/[^a-f0-9]/', '', (string) in('t', ''));
  $f = one('SELECT f.*, m.thread FROM files f LEFT JOIN messages m ON m.file_id = f.id WHERE f.token = ? LIMIT 1', [$token]) ?? fail(404, 'Arquivo não encontrado.');
  if ($f['thread'] !== null) {
    if (!canSee($f['thread'], (int) $u['id'])) fail(403, 'Sem acesso a esse arquivo.');
  } else {
    // Áudio explicando uma pendência: vê quem gravou e a gestão.
    $owner = val('SELECT user_id FROM day_tasks WHERE reason_file_id = ? LIMIT 1', [$f['id']]);
    if ($owner === null || ((int) $owner !== (int) $u['id'] && !isManager($u))) fail(403, 'Sem acesso a esse arquivo.');
  }
  $path = __DIR__ . '/../storage/' . $f['path'];
  if (!is_file($path)) fail(404, 'Arquivo não encontrado.');
  header_remove('Content-Type');
  header('Content-Type: ' . $f['mime']);
  header('Content-Length: ' . filesize($path));
  header('Cache-Control: private, max-age=86400');
  readfile($path);
  return new RawOut();
};

/** Gestão transforma uma mensagem em tarefa do dia. */
$R['POST message_task'] = function () {
  $m = requireManager();
  $msg = one('SELECT * FROM messages WHERE id = ?', [(int) int_('message_id')]) ?? fail(404, 'Mensagem não encontrada.');
  if (!canSee($msg['thread'], (int) $m['id'])) fail(403, 'Sem acesso a essa conversa.');
  $date = date_('date');
  $uid = (int) int_('user_id');
  $who = one('SELECT * FROM users WHERE id = ? AND active = 1', [$uid]) ?? fail(422, 'Escolha para quem é a tarefa.');
  $title = str('title', 120, true);
  $min = max(5, min(600, (int) int_('minutes', 30)));
  $room = int_('room_id') ?: null;
  q('INSERT INTO day_tasks (date, user_id, room_id, title, minutes, source, manager_note, created_by) VALUES (?,?,?,?,?,"extra",?,?)',
    [$date, $uid, $room, $title, $min, 'Pedido pela conversa', $m['id']]);
  $tid = lastId();
  $label = ($date === today() ? 'Nova tarefa de hoje' : 'Nova tarefa para ' . date('d/m', strtotime($date)));
  q('INSERT INTO messages (thread, sender_id, kind, body, day_task_id, created_at) VALUES (?,?,"tarefa",?,?,?)',
    [$msg['thread'], $m['id'], "$label|$title|{$who['name']}, " . fmtMin($min), $tid, now()]);
  return ['id' => $tid, 'load' => loadOn($date, $uid), 'cap' => (int) $who['cap_minutes']];
};

/** Áudio opcional explicando por que a tarefa ficou pendente. */
$R['POST task_audio'] = function () {
  $u = requireUser();
  $t = ownTask((int) ($_POST['id'] ?? 0));
  if ($t['status'] !== 'nao_feita') fail(409, 'Marque o motivo antes de enviar o áudio.');
  [$fid, $kind] = storeUpload($u);
  if ($kind !== 'audio') fail(415, 'Envie um áudio.');
  q('UPDATE day_tasks SET reason_file_id = ? WHERE id = ?', [$fid, $t['id']]);
};
