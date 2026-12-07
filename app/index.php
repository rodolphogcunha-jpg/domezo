<?php
// EqLar · casca do aplicativo web. Os arquivos levam a data de modificação na URL para nunca ficarem velhos no cache.
header('Cache-Control: no-cache');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: same-origin');
header('X-Frame-Options: DENY');
function v(string $f): string { return $f . '?v=' . @filemtime(__DIR__ . '/' . $f); }
?><!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow">
<meta name="theme-color" content="#F6F7F4">
<title>EqLar</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%231D2A2E'/%3E%3Cpath d='M9 16.5 16 10l7 6.5V23H9z' fill='%23F6F7F4'/%3E%3Crect x='14' y='18' width='4' height='5' fill='%23E39A52'/%3E%3C/svg%3E">
<link rel="manifest" href="manifest.webmanifest">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,500;12..96,600;12..96,700&family=Figtree:wght@400;500;600;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="<?= v('assets/app.css') ?>">
</head>
<body>
<div id="app" aria-live="polite"><div class="boot"><span class="logo-mark"></span></div></div>
<div id="toast" role="status"></div>
<script src="<?= v('assets/core.js') ?>"></script>
<script src="<?= v('assets/staff.js') ?>"></script>
<script src="<?= v('assets/chat.js') ?>"></script>
<script src="<?= v('assets/manage.js') ?>"></script>
<script src="<?= v('assets/settings.js') ?>"></script>
<script>EQ.start();</script>
</body>
</html>
