<?php
// EqLar · instalação: cria as tabelas e a casa inicial (rodar só uma vez, pela linha de comando)
declare(strict_types=1);
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
define('EQLAR', 1);
require __DIR__ . '/../api/lib/core.php';

$credFile = $argv[1] ?? null;
if (!$credFile) { fwrite(STDERR, "uso: php seed.php <arquivo-para-salvar-as-senhas>\n"); exit(1); }

foreach (array_filter(array_map('trim', explode(";\n", file_get_contents(__DIR__ . '/schema.sql')))) as $sql) {
  $sql = trim(preg_replace('/^--.*$/m', '', $sql));
  if ($sql) db()->exec($sql);
}
if ((int) val('SELECT COUNT(*) FROM users')) { echo "Já instalado. Nada foi alterado.\n"; exit(0); }

db()->beginTransaction();

foreach (['house_name' => 'Casa', 'radius' => '100', 'day_close' => '21:00', 'start_date' => date('Y-m-d')] as $k => $v) setSetting($k, $v);

// ---------- pessoas ----------
$people = [
  ['Rodolpho', 'rodolpho', 'admin', '#1D2A2E', null, null, 420],
  ['Nabii', 'nabii', 'gestao', '#3F7D5C', null, null, 420],
  ['José', 'jose', 'gestao', '#6B5B95', null, null, 420],
  ['Doméstica A', 'domestica.a', 'colab', '#E39A52', '06:00', '14:00', 420],
  ['Doméstica B', 'domestica.b', 'colab', '#4E5BA6', '14:00', '21:00', 360],
];
$creds = "# EqLar · senhas iniciais (cada pessoa troca no primeiro acesso)\n# https://rodolphogonzalez.com/sistemas/eqlar/app/\n";
$uid = [];
foreach ($people as [$name, $login, $role, $color, $ss, $se, $cap]) {
  $pass = randCode(10);
  q('INSERT INTO users (name, login, pass_hash, must_change, role, color, shift_start, shift_end, cap_minutes) VALUES (?,?,?,1,?,?,?,?,?)',
    [$name, $login, password_hash($pass, PASSWORD_DEFAULT), $role, $color, $ss, $se, $cap]);
  $uid[$login] = lastId();
  $creds .= str_pad($login, 14) . " $pass   ($name)\n";
}
$A = $uid['domestica.a']; $B = $uid['domestica.b'];

// ---------- cômodos ----------
$rooms = [
  ['2º andar', ['Suíte master', 'Closet', 'Sacadas', 'Suíte 2', 'Suíte 3', 'Escritório infantil', 'Roupeiro', 'Escadas']],
  ['1º andar', ['Cozinha', 'Sala', 'Lavabo', 'Lavanderia']],
  ['Área externa', ['Varanda', 'Área gourmet', 'Banheiro externo', 'Piscina']],
  ['Casa toda', ['Casa toda']],
];
$room = []; $sort = 0;
foreach ($rooms as [$area, $names]) foreach ($names as $n) {
  $sort += 10;
  q('INSERT INTO rooms (name, area, sort, nfc_code) VALUES (?,?,?,?)', [$n, $area, $sort, randCode()]);
  $room[$n] = lastId();
}

// ---------- tarefas e escala ----------
q('INSERT INTO templates (name) VALUES ("Rotina normal")');
$tpl = lastId();
setSetting('active_template', (string) $tpl);

$task = function (string $roomName, string $title, int $min, string $kind = 'regular', ?string $notes = null) use ($room): int {
  q('INSERT INTO tasks (room_id, title, minutes, kind, notes) VALUES (?,?,?,?,?)', [$room[$roomName], $title, $min, $kind, $notes]);
  return lastId();
};
$order = 0;
$assign = function (int $taskId, int $user, array $days, string $freq = 'semanal', int $nth = 1, int $parity = 0, int $share = 100) use ($tpl, &$order) {
  foreach ($days as $d) q('INSERT INTO assignments (template_id, task_id, user_id, weekday, freq, parity, nth, share_pct, sort) VALUES (?,?,?,?,?,?,?,?,?)',
    [$tpl, $taskId, $user, $d, $freq, $parity, $nth, $share, ++$order]);
};
$all = [1, 2, 3, 4, 5];

// Doméstica A · manhã: café, almoço, 2º andar e roupa (limite 7h)
$assign($task('Cozinha', 'Café da manhã', 30), $A, $all);
$assign($task('Suíte master', 'Arrumar camas e banheiros do 2º andar', 40, 'regular', 'Camas feitas, toalhas no lugar, pia e vaso limpos em todas as suítes.'), $A, $all);
$assign($task('Lavanderia', 'Lavar e estender a roupa do dia', 30), $A, $all);
$assign($task('Cozinha', 'Almoço', 75), $A, $all);
$assign($task('Cozinha', 'Cozinha limpa depois do almoço', 30), $A, $all);
$assign($task('Lavanderia', 'Roupa acumulada do fim de semana', 90), $A, [1]);
$assign($task('Suíte master', 'Troca de roupa de cama e banho', 60), $A, [1]);
$assign($task('Suíte master', 'Suíte master, closet e sacadas: limpeza pesada', 120), $A, [2]);
$passar = $task('Lavanderia', 'Passar e dobrar', 90, 'regular', 'Todas as peças são lavadas, passadas e dobradas.');
$assign($passar, $A, [2, 3, 4]);
$assign($task('Suíte 2', 'Suítes 2 e 3: limpeza pesada', 90), $A, [3]);
$assign($task('Escadas', 'Escadas', 30), $A, [3]);
$assign($task('Escritório infantil', 'Escritório infantil: limpeza pesada', 60), $A, [4]);
$assign($task('Roupeiro', 'Roupeiro organizado', 30), $A, [4]);
$assign($task('Casa toda', 'Vidros internos do 2º andar', 60), $A, [5]);
$assign($task('Lavanderia', 'Roupa toda passada e guardada', 120), $A, [5]);
$assign($task('Suíte master', 'Colchões: aspirar e virar', 30, 'periodica'), $A, [4], 'quinzenal', 1, 0);
$assign($task('Suíte 2', 'Cortinas do 2º andar', 30, 'periodica'), $A, [1], 'mensal', 1);

// Doméstica B · tarde: área externa, sala, lavanderia e jantar (limite 6h)
$assign($task('Sala', 'Sala e lavabo arrumados', 30), $B, $all);
$assign($task('Varanda', 'Varanda varrida', 20), $B, $all);
$assign($task('Cozinha', 'Jantar', 90), $B, $all);
$assign($task('Cozinha', 'Cozinha limpa depois do jantar', 30), $B, $all);
$assign($task('Casa toda', 'Fechar a casa', 10, 'regular', 'Portas, janelas, luzes externas e alarme.'), $B, $all);
$assign($task('Área gourmet', 'Área gourmet depois do uso do fim de semana', 90), $B, [1]);
$assign($task('Banheiro externo', 'Banheiro externo', 30), $B, [1]);
$assign($task('Varanda', 'Varanda lavada', 60), $B, [2]);
$assign($task('Piscina', 'Entorno da piscina', 45, 'regular', 'Limpeza do piso e espreguiçadeiras. Tratamento da água é com o piscineiro.'), $B, [2]);
$assign($task('Sala', 'Sala, lavabo e lavanderia: limpeza pesada', 90), $B, [3]);
$assign($task('Sala', 'Vidros internos do 1º andar', 60), $B, [3]);
$assign($task('Cozinha', 'Cozinha pesada: geladeira, armários e forno', 120), $B, [4]);
$assign($task('Varanda', 'Vidros externos (só do chão, com rodo extensor)', 45), $B, [4]);
$assign($task('Área gourmet', 'Área gourmet pronta para o fim de semana', 75), $B, [5]);
$assign($task('Piscina', 'Varanda e piscina prontas', 45), $B, [5]);
$assign($task('Cozinha', 'Despensa: validades e organização', 45, 'periodica'), $B, [5], 'mensal', 1);
$assign($task('Banheiro externo', 'Rejuntes da área externa', 60, 'periodica'), $B, [2], 'mensal', 2);

// ---------- manual, versão 1 ----------
$manual = [
  ['Conduta e convivência', "Chegue no horário do seu turno e registre a entrada pelo app.\nUse o uniforme e mantenha o celular no bolso durante as tarefas, salvo para o app e recados da casa.\nTudo o que acontece na casa e com a família é sigiloso.\nVisitas pessoais não entram sem combinar com a gestão.\nQuando a família tiver convidados, siga as orientações do recado do dia."],
  ['Ponto: entrada e saída', "Registre a entrada ao chegar e a saída ao ir embora. O botão só libera a menos de 100 m da casa.\nO intervalo de 1 hora, como manda a LC 150/2015, já fica pré-anotado no espelho de ponto. Não é preciso registrar.\nEsqueceu de marcar? Avise a gestão pela conversa no mesmo dia. A correção fica anotada com o motivo.\nNo fim do mês, confira o espelho de ponto no app e dê o aceite."],
  ['Segurança', "Nunca misture produtos de limpeza, principalmente cloro com amoníaco ou com ácidos.\nVidros externos só do chão, com rodo extensor. Nada de escada alta.\nNa área da piscina, atenção redobrada quando as crianças estiverem por perto.\nProdutos de limpeza ficam fora do alcance das crianças."],
  ['Como cada ambiente deve ficar', "Cama arrumada com a colcha esticada e as almofadas no lugar.\nBanheiro pronto: pia, espelho e vaso limpos, toalhas trocadas quando for o dia, lixo vazio.\nÁrea gourmet pronta para o fim de semana: louça guardada, bancadas limpas, geladeira organizada."],
  ['Cuidado com as roupas', "Todas as peças são lavadas, passadas e dobradas.\nLeia a etiqueta antes de lavar. Separe por cor e tecido.\nRegule o ferro pela etiqueta. Na dúvida, pergunte antes.\nPeças delicadas não vão à máquina sem autorização."],
  ['Quando avisar a gestão', "Algo quebrou, faltou produto ou viu algo estranho na casa: avise pela conversa do app, com uma foto se ajudar.\nSe uma tarefa não deu para fazer, marque \"Não deu\" e escolha o motivo. Isso não é bronca, ajuda a ajustar a escala."],
  ['Direitos', "Férias, 13º salário, atestados e faltas seguem a LC 150/2015.\nAtestados e pedidos de férias são combinados com a gestão. Na segunda fase do app, tudo isso fica dentro dele."],
];
q('INSERT INTO manual_versions (version, sections, published_at, author_id) VALUES (1, ?, ?, ?)', [json_encode(array_map(fn($s) => ['title' => $s[0], 'body' => $s[1]], $manual), JSON_UNESCAPED_UNICODE), now(), $uid['rodolpho']]);

db()->commit();
file_put_contents($credFile, $creds);
echo "Instalado. Senhas iniciais salvas em $credFile\n";
