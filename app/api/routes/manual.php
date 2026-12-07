<?php
// EqLar · manual com versões e aceite digital
declare(strict_types=1);
if (!defined('EQLAR')) { http_response_code(404); exit; }

$R['GET manual'] = function () {
  $u = requireUser();
  $v = one('SELECT * FROM manual_versions ORDER BY id DESC LIMIT 1');
  if (!$v) return ['version' => null];
  $acc = one('SELECT accepted_at FROM manual_accepts WHERE user_id = ? AND version_id = ?', [$u['id'], $v['id']]);
  $out = ['version' => ['id' => (int) $v['id'], 'version' => (int) $v['version'], 'published_at' => $v['published_at'],
    'sections' => json_decode($v['sections'], true)], 'accepted_at' => $acc['accepted_at'] ?? null];
  if (isManager($u)) {
    $out['accepts'] = all('SELECT u.id, u.name, a.accepted_at FROM users u LEFT JOIN manual_accepts a ON a.user_id = u.id AND a.version_id = ?
      WHERE u.active = 1 AND u.role = "colab" ORDER BY u.name', [$v['id']]);
    $out['history'] = all('SELECT id, version, published_at FROM manual_versions ORDER BY id DESC');
  }
  return $out;
};

$R['POST manual_publish'] = function () {
  $m = requireManager();
  $sections = [];
  foreach ((array) in('sections', []) as $s) {
    $t = trim(mb_substr((string) ($s['title'] ?? ''), 0, 120));
    $b = trim(mb_substr((string) ($s['body'] ?? ''), 0, 8000));
    if ($t !== '' || $b !== '') $sections[] = ['title' => $t, 'body' => $b];
  }
  if (!$sections) fail(422, 'O manual precisa de pelo menos um capítulo.');
  $ver = (int) val('SELECT COALESCE(MAX(version), 0) + 1 FROM manual_versions');
  q('INSERT INTO manual_versions (version, sections, published_at, author_id) VALUES (?,?,?,?)', [$ver, json_encode($sections, JSON_UNESCAPED_UNICODE), now(), $m['id']]);
  return ['version' => $ver];
};

$R['POST manual_accept'] = function () {
  $u = requireUser();
  $vid = (int) int_('version_id');
  if (!val('SELECT id FROM manual_versions WHERE id = ?', [$vid])) fail(404, 'Versão não encontrada.');
  q('INSERT IGNORE INTO manual_accepts (user_id, version_id, accepted_at, ip) VALUES (?,?,?,?)', [$u['id'], $vid, now(), clientIp()]);
};
