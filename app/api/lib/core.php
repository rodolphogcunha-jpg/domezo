<?php
// EqLar · núcleo da API
declare(strict_types=1);
if (!defined('EQLAR')) { http_response_code(404); exit; }

ini_set('display_errors', '0');
error_reporting(E_ALL);
date_default_timezone_set('America/Sao_Paulo');
mb_internal_encoding('UTF-8');

final class HttpError extends Exception {
  public int $status;
  public function __construct(int $status, string $msg) { parent::__construct($msg); $this->status = $status; }
}

function fail(int $status, string $msg): never { throw new HttpError($status, $msg); }

function cfg(): array {
  static $c = null;
  if ($c === null) {
    $local = __DIR__ . '/../config.local.php';
    $c = is_file($local) ? require $local : require __DIR__ . '/../config.php';
  }
  return $c;
}

function db(): PDO {
  static $pdo = null;
  if ($pdo) return $pdo;
  $d = cfg()['db'];
  $pdo = new PDO("mysql:host={$d['host']};dbname={$d['name']};charset=utf8mb4", $d['user'], $d['pass'], [
    PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
    PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    PDO::ATTR_EMULATE_PREPARES => false,
  ]);
  $off = (new DateTime())->format('P');
  $pdo->exec("SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci, time_zone = '$off'");
  return $pdo;
}

function q(string $sql, array $p = []): PDOStatement { $s = db()->prepare($sql); $s->execute($p); return $s; }
function all(string $sql, array $p = []): array { return q($sql, $p)->fetchAll(); }
function one(string $sql, array $p = []): ?array { $r = q($sql, $p)->fetch(); return $r ?: null; }
function val(string $sql, array $p = []) { $r = q($sql, $p)->fetchColumn(); return $r === false ? null : $r; }
function lastId(): int { return (int) db()->lastInsertId(); }

function now(): string { return date('Y-m-d H:i:s'); }
function today(): string { return date('Y-m-d'); }

function setting(string $k, $default = null) {
  static $cache = null;
  if ($cache === null) { $cache = []; foreach (all('SELECT k, v FROM settings') as $r) $cache[$r['k']] = $r['v']; }
  return array_key_exists($k, $cache) ? $cache[$k] : $default;
}
function setSetting(string $k, ?string $v): void {
  q('INSERT INTO settings (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v)', [$k, $v]);
}

/* ---------- entrada ---------- */
function body(): array {
  static $b = null;
  if ($b !== null) return $b;
  $raw = file_get_contents('php://input');
  $b = $raw ? (json_decode($raw, true) ?? []) : [];
  if (!is_array($b)) $b = [];
  return $b;
}
function in(string $k, $default = null) { $b = body(); return $b[$k] ?? ($_GET[$k] ?? $default); }
function str(string $k, int $max = 255, bool $required = false): ?string {
  $v = in($k);
  if ($v === null || (is_string($v) && trim($v) === '')) { if ($required) fail(422, "Preencha o campo $k."); return null; }
  $v = trim((string) $v);
  return mb_substr($v, 0, $max);
}
function int_(string $k, ?int $default = null): ?int { $v = in($k); return ($v === null || $v === '') ? $default : (int) $v; }
function date_(string $k, ?string $default = null): string {
  $v = in($k, $default ?? today());
  if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', (string) $v)) fail(422, 'Data inválida.');
  return (string) $v;
}

/* ---------- sessão e perfis ---------- */
function startSession(): void {
  $path = cfg()['cookie_path'] ?? '/';
  session_name('EQLARSID');
  session_set_cookie_params([
    'lifetime' => 60 * 60 * 24 * 30, 'path' => $path,
    'secure' => !empty($_SERVER['HTTPS']) || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https'),
    'httponly' => true, 'samesite' => 'Lax',
  ]);
  ini_set('session.gc_maxlifetime', (string) (60 * 60 * 24 * 30));
  session_start();
}

function me(): ?array {
  static $u = false;
  if ($u !== false) return $u;
  $id = $_SESSION['uid'] ?? null;
  // App Android: entra com o token do aparelho, que não expira com a sessão do servidor.
  if (!$id && ($tok = deviceToken())) {
    $d = one('SELECT id, user_id FROM devices WHERE token_hash = ?', [hash('sha256', $tok)]);
    if ($d) { $id = (int) $d['user_id']; q('UPDATE devices SET last_used = ? WHERE id = ?', [now(), $d['id']]); }
  }
  $u = $id ? one('SELECT * FROM users WHERE id = ? AND active = 1', [$id]) : null;
  if ($u && (!$u['last_seen'] || strtotime($u['last_seen']) < time() - 60)) q('UPDATE users SET last_seen = ? WHERE id = ?', [now(), $u['id']]);
  return $u;
}
function deviceToken(): string {
  $t = (string) ($_SERVER['HTTP_X_EQLAR_TOKEN'] ?? '');
  return preg_match('/^[a-f0-9]{64}$/', $t) ? $t : '';
}
function requireUser(): array { $u = me(); if (!$u) fail(401, 'Entre de novo para continuar.'); return $u; }
function isManager(?array $u = null): bool { $u = $u ?? me(); return $u && in_array($u['role'], ['admin', 'gestao'], true); }
function requireManager(): array { $u = requireUser(); if (!isManager($u)) fail(403, 'Só a gestão pode fazer isso.'); return $u; }

function publicUser(array $u): array {
  return [
    'id' => (int) $u['id'], 'name' => $u['name'], 'login' => $u['login'], 'role' => $u['role'], 'color' => $u['color'],
    'shift_start' => $u['shift_start'] ? substr($u['shift_start'], 0, 5) : null,
    'shift_end' => $u['shift_end'] ? substr($u['shift_end'], 0, 5) : null,
    'cap_minutes' => (int) $u['cap_minutes'], 'workdays' => array_map('intval', array_filter(explode(',', $u['workdays']))),
    'active' => (int) $u['active'], 'must_change' => (int) $u['must_change'], 'last_seen' => $u['last_seen'],
  ];
}

/* ---------- histórico ---------- */
function logChange(string $entity, int $id, string $action, string $summary, ?array $before, ?array $after): void {
  q('INSERT INTO change_log (user_id, entity, entity_id, action, summary, before_json, after_json, at) VALUES (?,?,?,?,?,?,?,?)', [
    me()['id'], $entity, $id, $action, mb_substr($summary, 0, 255),
    $before ? json_encode($before, JSON_UNESCAPED_UNICODE) : null,
    $after ? json_encode($after, JSON_UNESCAPED_UNICODE) : null, now(),
  ]);
}

/* ---------- utilidades ---------- */
function randCode(int $len = 10): string {
  $abc = 'abcdefghjkmnpqrstuvwxyz23456789'; $s = '';
  for ($i = 0; $i < $len; $i++) $s .= $abc[random_int(0, strlen($abc) - 1)];
  return $s;
}
function haversine(float $lat1, float $lng1, float $lat2, float $lng2): float {
  $r = 6371000; $dLat = deg2rad($lat2 - $lat1); $dLng = deg2rad($lng2 - $lng1);
  $a = sin($dLat / 2) ** 2 + cos(deg2rad($lat1)) * cos(deg2rad($lat2)) * sin($dLng / 2) ** 2;
  return 2 * $r * asin(min(1, sqrt($a)));
}
function clientIp(): string { return substr($_SERVER['REMOTE_ADDR'] ?? '', 0, 45); }
function fmtMin(int $m): string { $h = intdiv($m, 60); $r = $m % 60; return $h ? ($r ? "{$h}h" . str_pad((string) $r, 2, '0', STR_PAD_LEFT) : "{$h}h") : "{$r} min"; }
