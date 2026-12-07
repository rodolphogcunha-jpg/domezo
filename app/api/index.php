<?php
// EqLar · ponto de entrada da API: api/?r=<rota>
declare(strict_types=1);
define('EQLAR', 1);
require __DIR__ . '/lib/core.php';
require __DIR__ . '/lib/schedule.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: same-origin');

$R = [];
foreach (['auth', 'day', 'manage', 'ponto', 'chat', 'manual'] as $f) require __DIR__ . "/routes/$f.php";

try {
  $method = $_SERVER['REQUEST_METHOD'];
  $route = preg_replace('/[^a-z_]/', '', (string) ($_GET['r'] ?? ''));
  $key = "$method $route";
  if (!isset($R[$key])) fail(404, 'Rota não encontrada.');

  if ($method !== 'GET') {
    // Proteção contra envio de outro site: exige o cabeçalho próprio e a mesma origem.
    if (($_SERVER['HTTP_X_EQLAR'] ?? '') !== '1') fail(403, 'Requisição recusada.');
    $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
    if ($origin) {
      $o = parse_url($origin);
      $oHost = ($o['host'] ?? '') . (isset($o['port']) ? ':' . $o['port'] : '');
      if (strcasecmp($oHost, (string) ($_SERVER['HTTP_HOST'] ?? '')) !== 0) fail(403, 'Origem recusada.');
    }
  }

  // O app Android usa o token do aparelho e não abre sessão (evita um arquivo de sessão por requisição).
  if (!deviceToken() && !($route === 'login' && in('device'))) startSession();
  // Só login e logout gravam na sessão; nas outras rotas a trava é liberada cedo
  // para que o chat (consultas frequentes) não espere outras requisições.
  if ($route !== 'login' && $route !== 'logout') session_write_close();
  $out = $R[$key]();
  if ($out === null) $out = ['ok' => true];
  if (!($out instanceof RawOut)) echo json_encode($out, JSON_UNESCAPED_UNICODE);
} catch (HttpError $e) {
  http_response_code($e->status);
  echo json_encode(['error' => $e->getMessage()], JSON_UNESCAPED_UNICODE);
} catch (Throwable $e) {
  error_log('[eqlar] ' . $e->getMessage() . ' @ ' . $e->getFile() . ':' . $e->getLine());
  http_response_code(500);
  echo json_encode(['error' => 'Algo deu errado no servidor. Tente de novo.'], JSON_UNESCAPED_UNICODE);
}

final class RawOut {}
