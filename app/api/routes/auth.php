<?php
// EqLar · login, sessão e dados iniciais
declare(strict_types=1);
if (!defined('EQLAR')) { http_response_code(404); exit; }

$R['POST login'] = function () {
  $login = mb_strtolower((string) str('login', 40, true));
  $pass = (string) in('password', '');
  $ip = clientIp();
  $recent = (int) val('SELECT COUNT(*) FROM login_attempts WHERE ip = ? AND ok = 0 AND at > ?', [$ip, date('Y-m-d H:i:s', time() - 900)]);
  if ($recent >= 8) fail(429, 'Muitas tentativas. Espere 15 minutos e tente de novo.');
  $u = one('SELECT * FROM users WHERE login = ? AND active = 1', [$login]);
  $ok = $u && password_verify($pass, $u['pass_hash']);
  q('INSERT INTO login_attempts (ip, login, ok, at) VALUES (?,?,?,?)', [$ip, $login, $ok ? 1 : 0, now()]);
  if (!$ok) fail(401, 'Usuário ou senha não conferem.');
  if ($device = str('device', 80)) {
    $tok = bin2hex(random_bytes(32));
    q('INSERT INTO devices (user_id, token_hash, label, created_at, last_used) VALUES (?,?,?,?,?)', [$u['id'], hash('sha256', $tok), $device, now(), now()]);
    return ['user' => publicUser($u), 'token' => $tok];
  }
  session_regenerate_id(true);
  $_SESSION['uid'] = (int) $u['id'];
  return ['user' => publicUser($u)];
};

$R['POST logout'] = function () {
  if ($tok = deviceToken()) { q('DELETE FROM devices WHERE token_hash = ?', [hash('sha256', $tok)]); return ['ok' => true]; }
  $_SESSION = [];
  session_destroy();
  return ['ok' => true];
};

$R['POST password'] = function () {
  $u = requireUser();
  $cur = (string) in('current', '');
  $new = (string) in('new', '');
  if (!password_verify($cur, $u['pass_hash'])) fail(422, 'A senha atual não confere.');
  if (mb_strlen($new) < 6) fail(422, 'A nova senha precisa ter pelo menos 6 caracteres.');
  q('UPDATE users SET pass_hash = ?, must_change = 0 WHERE id = ?', [password_hash($new, PASSWORD_DEFAULT), $u['id']]);
};

/** Tudo o que o app precisa ao abrir. */
$R['GET me'] = function () {
  $u = me();
  if (!$u) return ['user' => null];
  $manual = one('SELECT id, version, published_at FROM manual_versions ORDER BY id DESC LIMIT 1');
  $accepted = $manual ? (bool) val('SELECT 1 FROM manual_accepts WHERE user_id = ? AND version_id = ?', [$u['id'], $manual['id']]) : true;
  return [
    'user' => publicUser($u),
    'house' => [
      'name' => setting('house_name', 'Casa'),
      'lat' => setting('lat') !== null && setting('lat') !== '' ? (float) setting('lat') : null,
      'lng' => setting('lng') !== null && setting('lng') !== '' ? (float) setting('lng') : null,
      'radius' => (int) setting('radius', '100'),
      'day_close' => setting('day_close', '21:00'),
      'start_date' => setting('start_date', today()),
    ],
    'team' => array_map(fn($x) => ['id' => (int) $x['id'], 'name' => $x['name'], 'role' => $x['role'], 'color' => $x['color'],
      'shift_start' => $x['shift_start'] ? substr($x['shift_start'], 0, 5) : null, 'shift_end' => $x['shift_end'] ? substr($x['shift_end'], 0, 5) : null,
      'cap_minutes' => (int) $x['cap_minutes'], 'workdays' => array_map('intval', array_filter(explode(',', $x['workdays'])))],
      all('SELECT * FROM users WHERE active = 1 ORDER BY role = "colab" DESC, name')),
    'manual_pending' => $u['role'] === 'colab' && !$accepted ? (int) $manual['version'] : null,
    'today' => today(),
    'now' => date('H:i'),
  ];
};
