<?php
// EqLar · ponto: entrada e saída dentro do raio da casa, espelho do mês
declare(strict_types=1);
if (!defined('EQLAR')) { http_response_code(404); exit; }

function nextKind(int $uid, string $date): string {
  $last = val('SELECT kind FROM punches WHERE user_id = ? AND DATE(at) = ? AND voided = 0 ORDER BY at DESC, id DESC LIMIT 1', [$uid, $date]);
  return $last === 'entrada' ? 'saida' : 'entrada';
}

$R['GET punch_state'] = function () {
  $u = requireUser();
  return ['next' => nextKind((int) $u['id'], today()),
    'today' => all('SELECT kind, at, source FROM punches WHERE user_id = ? AND DATE(at) = ? AND voided = 0 ORDER BY at', [$u['id'], today()])];
};

$R['POST punch'] = function () {
  $u = requireUser();
  $lat = setting('lat'); $lng = setting('lng');
  if ($lat === null || $lat === '' || $lng === null || $lng === '') fail(409, 'A gestão ainda não marcou o centro da casa no mapa. Avise a gestão.');
  $radius = (int) setting('radius', '100');
  $pLat = (float) in('lat'); $pLng = (float) in('lng');
  $acc = (int) round((float) in('accuracy', 999));
  if (!$pLat && !$pLng) fail(422, 'Não foi possível ler a localização do celular.');
  if (in('mock')) fail(422, 'O celular está usando uma localização simulada. Desligue o aplicativo de GPS falso para registrar o ponto.');
  if ($acc > 60) fail(422, "O sinal do GPS está fraco (precisão de {$acc} m). Vá para perto de uma janela ou área aberta e tente de novo.");
  $dist = (int) round(haversine((float) $lat, (float) $lng, $pLat, $pLng));
  if ($dist > $radius) fail(422, "Você está a {$dist} m da casa. O ponto só funciona a menos de {$radius} m.");

  // Registro feito sem internet: usa a hora guardada no celular, se for recente.
  $at = now(); $source = 'app';
  $cap = in('captured_at');
  $age = in('age_seconds');
  if ($age !== null && is_numeric($age)) {
    // App Android: quantos segundos se passaram desde o toque, medidos por um relógio que a pessoa não ajusta.
    // Assim a hora vale mesmo se o relógio do celular estiver errado.
    $age = (int) $age;
    if ($age < 0 || $age > 12 * 3600) fail(422, 'Esse registro ficou guardado tempo demais no celular. Avise a gestão para anotar o horário.');
    if ($age > 60) { $at = date('Y-m-d H:i:s', time() - $age); $source = 'offline'; }
  } elseif ($cap) {
    $ts = strtotime((string) $cap);
    if ($ts && $ts <= time() + 60 && $ts >= time() - 12 * 3600) { $at = date('Y-m-d H:i:s', min($ts, time())); $source = 'offline'; }
  }
  $date = substr($at, 0, 10);
  $kind = nextKind((int) $u['id'], $date);
  $wanted = in('kind');
  if ($wanted && $wanted !== $kind) fail(409, $kind === 'entrada' ? 'Falta registrar a entrada antes da saída.' : 'A entrada de hoje já foi registrada.');
  $recent = val('SELECT at FROM punches WHERE user_id = ? AND voided = 0 ORDER BY at DESC LIMIT 1', [$u['id']]);
  if ($source === 'offline' && $recent && strtotime($at) < strtotime($recent)) fail(409, 'A hora guardada no celular ficou antes do último registro. Avise a gestão para anotar o horário certo.');
  if ($recent && abs(strtotime($at) - strtotime($recent)) < 60) fail(409, 'Esse registro já foi feito agora há pouco.');
  q('INSERT INTO punches (user_id, kind, at, lat, lng, accuracy, distance_m, source) VALUES (?,?,?,?,?,?,?,?)', [$u['id'], $kind, $at, $pLat, $pLng, $acc, $dist, $source]);
  return ['kind' => $kind, 'at' => $at, 'distance' => $dist];
};

/** Espelho do mês: entrada, saída, intervalo pré-anotado de 1h e horas trabalhadas. */
$R['GET ponto'] = function () {
  $u = requireUser();
  $uid = isManager($u) ? (int_('user_id') ?: (int) $u['id']) : (int) $u['id'];
  $who = one('SELECT * FROM users WHERE id = ?', [$uid]) ?? fail(404, 'Pessoa não encontrada.');
  $month = preg_match('/^\d{4}-\d{2}$/', (string) in('month')) ? (string) in('month') : date('Y-m');
  $first = "$month-01"; $last = date('Y-m-t', strtotime($first));
  $rows = all('SELECT id, kind, at, source, reason, distance_m FROM punches WHERE user_id = ? AND voided = 0 AND at BETWEEN ? AND ? ORDER BY at',
    [$uid, "$first 00:00:00", "$last 23:59:59"]);
  $by = [];
  foreach ($rows as $r) $by[substr($r['at'], 0, 10)][] = $r;
  $days = []; $totalWorked = 0; $totalExtra = 0;
  $workdays = array_map('intval', explode(',', $who['workdays']));
  for ($d = $first; $d <= $last; $d = date('Y-m-d', strtotime("$d +1 day"))) {
    $ps = $by[$d] ?? [];
    $in = null; $out = null; $worked = 0; $brk = null;
    foreach ($ps as $p) {
      if ($p['kind'] === 'entrada' && !$in) $in = $p;
      if ($p['kind'] === 'saida') $out = $p;
    }
    if ($in && $out) {
      $span = (int) round((strtotime($out['at']) - strtotime($in['at'])) / 60);
      $brkMin = $span > 360 ? 60 : ($span > 240 ? 15 : 0);
      $brk = $brkMin === 60 ? '1h pré-anotada' : ($brkMin ? '15 min' : null);
      $worked = max(0, $span - $brkMin);
    }
    $extra = max(0, $worked - 480);
    $totalWorked += $worked; $totalExtra += $extra;
    $days[] = [
      'date' => $d, 'weekday' => (int) date('N', strtotime($d)), 'expected' => in_array((int) date('N', strtotime($d)), $workdays, true),
      'punches' => $ps, 'in' => $in ? substr($in['at'], 11, 5) : null, 'out' => $out ? substr($out['at'], 11, 5) : null,
      'break' => $brk,
      'worked' => $worked, 'extra' => $extra, 'future' => $d > today(),
    ];
  }
  $acc = one('SELECT accepted_at FROM punch_accepts WHERE user_id = ? AND month = ?', [$uid, $month]);
  return ['user' => publicUser($who), 'month' => $month, 'days' => $days, 'total' => $totalWorked, 'extra' => $totalExtra,
    'accepted_at' => $acc['accepted_at'] ?? null, 'can_accept' => $month < date('Y-m') || date('j') >= 25];
};

$R['POST punch_accept'] = function () {
  $u = requireUser();
  $month = preg_match('/^\d{4}-\d{2}$/', (string) in('month')) ? (string) in('month') : fail(422, 'Mês inválido.');
  q('INSERT IGNORE INTO punch_accepts (user_id, month, accepted_at) VALUES (?,?,?)', [$u['id'], $month, now()]);
};

/** Gestão corrige um esquecimento: fica marcado como manual, com o motivo. */
$R['POST punch_manual'] = function () {
  $m = requireManager();
  $uid = (int) int_('user_id');
  if (!one('SELECT id FROM users WHERE id = ?', [$uid])) fail(422, 'Escolha a pessoa.');
  $kind = in('kind') === 'saida' ? 'saida' : 'entrada';
  $at = (string) in('at', '');
  if (!preg_match('/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}$/', $at)) fail(422, 'Informe data e hora.');
  $reason = str('reason', 255, true);
  q('INSERT INTO punches (user_id, kind, at, source, reason, created_by) VALUES (?,?,?,"manual",?,?)', [$uid, $kind, str_replace('T', ' ', $at) . ':00', $reason, $m['id']]);
  $month = substr($at, 0, 7);
  q('DELETE FROM punch_accepts WHERE user_id = ? AND month = ?', [$uid, $month]);
};
$R['POST punch_void'] = function () {
  requireManager();
  $p = one('SELECT * FROM punches WHERE id = ?', [(int) int_('id')]) ?? fail(404, 'Registro não encontrado.');
  q('UPDATE punches SET voided = 1, reason = CONCAT(COALESCE(reason, ""), " · anulado: ", ?) WHERE id = ?', [str('reason', 120) ?? 'sem motivo', $p['id']]);
  q('DELETE FROM punch_accepts WHERE user_id = ? AND month = ?', [$p['user_id'], substr($p['at'], 0, 7)]);
};
