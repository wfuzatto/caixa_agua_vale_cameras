<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="icon" href="data:,"><title>Vale Água · Monitoramento</title>
<link rel="stylesheet" href="assets/bootstrap.min.css"><link rel="stylesheet" href="assets/style.css">
<script defer src="assets/chart.umd.js"></script><script defer src="assets/vision.js"></script><script defer src="assets/app.js"></script><script defer src="assets/calibrate.js"></script>
</head>
<body>
<div id="toast" hidden role="alert"></div>
<section id="signin" hidden><form id="login" class="panel">
<div class="brand"><i>≋</i> Vale Água</div><h3>Acesso ao painel</h3>
<label>Usuário<input autocomplete="username" name="login" required></label>
<label>Senha<input type="password" autocomplete="current-password" name="password" required></label>
<button class="btn btn-primary w-100">Entrar</button></form></section>
<div id="shell" hidden>
<aside>
<div class="brand"><i>≋</i> Vale Água</div>
<small>MONITORAMENTO</small>
<nav>
<button data-page="home">Visão geral</button><button data-page="history">Histórico</button>
<button data-page="photos">Fotos e análise</button><button data-page="alerts">Alertas <b id="count"></b></button>
<button data-page="settings" class="tech">Calibração</button><button data-page="manage" class="admin">Administração</button>
</nav><div class="account"><span id="account"></span><button id="logout">Sair</button></div>
</aside>
<main>
<header><div><small>RESERVATÓRIOS / <span id="crumb"></span></small><h2 id="title"></h2></div>
<div class="d-flex gap-2 flex-wrap"><select id="tank" aria-label="Caixa"></select><button id="upload" class="btn btn-primary tech">＋ Analisar foto</button></div></header>
<div id="notice" hidden></div>
<section id="home">
<div class="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3"><div id="status"></div><span id="clock"></span></div>
<div id="metrics" class="metrics"></div>
<div class="split mt-3">
<article class="panel"><h5>Reservatório <span id="capacity"></span></h5>
<div class="gauge"><div class="vessel"><div id="water"></div><strong id="gaugeText"></strong></div><div id="inlets"></div></div>
</article>
<article class="panel"><h5>Visão da câmera <button id="overlay" class="link">Ver original</button></h5>
<div id="preview" class="preview"></div><div class="caption" id="caption"></div></article>
</div></section>
<section class="panel mt-3" id="plot">
<div class="d-flex justify-content-between flex-wrap gap-2 align-items-center"><h5 class="m-0">Evolução do nível</h5>
<div class="d-flex gap-2"><select id="unit" aria-label="Unidade"><option value="pct">Nível (%)</option><option value="height">Altura (m)</option><option value="liters">Litros</option></select>
<select id="hours" aria-label="Período"><option value="1">1 hora</option><option value="6">6 horas</option><option value="24" selected>24 horas</option><option value="168">7 dias</option><option value="720">30 dias</option><option value="custom">Período</option></select></div></div>
<form id="range" hidden class="mt-3"><div class="d-flex gap-2 flex-wrap align-items-end"><label>De<input required type="date" name="from"></label><label>Até<input required type="date" name="to"></label><button class="btn btn-primary mb-3">Filtrar</button></div></form>
<div id="stats" class="caption"></div><div class="chart"><canvas id="chart"></canvas></div>
<div id="flowbar"></div></section>
<section id="history" class="panel mt-3"><h5>Leituras <a id="csv">Exportar CSV</a></h5><details class="mb-3"><summary>Comparativo diário</summary><div id="days"></div></details><div id="log"></div><div class="d-flex justify-content-between"><button id="prev" class="link">Anterior</button><span id="page"></span><button id="next" class="link">Próxima</button></div></section>
<section id="photos">
<article class="panel tech"><h5>Reconhecimento de imagem</h5>
<p>Use uma foto frontal do interior, com a câmera fixa acima da água. Referências ficam fora do histórico operacional.</p>
<input id="file" type="file" accept="image/png,image/jpeg,image/webp">
<div id="analysis" hidden><div id="candidate" class="preview mt-3"></div><p id="result"></p>
<label class="d-flex gap-2"><input type="checkbox" id="ref" checked> Guardar como referência de calibração</label>
<button class="btn btn-primary" id="save">Salvar análise</button></div></article>
<article class="panel mt-3"><h5>Referências</h5><div id="gallery"></div></article></section>
<section id="alerts" class="panel"><h5>Ocorrências</h5><div id="events"></div></section>
<section id="settings" class="panel"><form id="config">
<h5>Geometria e limites</h5><div class="fields" id="inputs"></div>
<h5>Curva de calibração</h5><p>Informe um par por linha, com ponto decimal e espaço entre os números. Use o índice extraído em Fotos e análise e a altura medida em campo. Ordene do menor para o maior.</p>
<div class="fields"><label>Índice e altura (m)<textarea name="points" required></textarea></label>
<label>Altura (m) e litros · opcional<textarea name="table" placeholder="0 0&#10;30 150000"></textarea></label>
<label>Abertura e fechamento (%) · A e B<textarea name="limits" required></textarea></label></div>
<h5>Áreas de detecção das entradas</h5>
<p>Selecione uma referência e desenhe um retângulo sobre cada jato próximo da saída. Os retângulos acompanham o diâmetro aparente. Valide também com as saídas fechadas.</p>
<div class="d-flex flex-wrap gap-2 mb-3"><select id="pick" aria-label="Referência"></select><select id="which" aria-label="Entrada"><option value="0">Entrada A</option><option value="1">Entrada B</option></select>
<button type="button" class="link" id="clearRegions">Limpar áreas</button></div>
<canvas id="zones"></canvas><p id="zoneStatus"></p>
<p>Salvar cria uma nova versão. O histórico anterior é preservado e a tendência recomeça.</p>
<button class="btn btn-primary">Salvar calibração</button></form></section>
<section id="manage" class="split">
<form id="create" class="panel"><h5>Nova caixa</h5><label>Nome<input name="name" required maxlength="80"></label><p>A nova caixa usará os parâmetros iniciais. Calibre antes da operação.</p><button class="btn btn-primary">Cadastrar</button></form>
<form id="user" class="panel"><h5>Novo usuário</h5><label>Login<input name="login" required></label><label>Senha<input name="password" type="password" required minlength="12"></label><label>Perfil<select name="role"><option value="operador">Operador</option><option value="tecnico">Técnico</option><option value="admin">Administrador</option></select></label><button class="btn btn-primary">Criar usuário</button></form></section>
<footer>Vale Água · Medições ópticas estimadas <span id="version"></span></footer>
</main></div>
<dialog id="detail"><h5>Inspeção da captura <button class="link" onclick="this.closest('dialog').close()">Fechar ×</button></h5><div id="comparison"></div><p id="summary"></p><form id="review" hidden><div class="d-flex align-items-end flex-wrap gap-2"><label>Altura aferida (m)<input name="height" type="number" step="0.001" min="0" required></label><label>Motivo da revisão<input name="note" required maxlength="100"></label><button class="btn btn-primary mb-3">Registrar revisão</button></div></form></dialog>
</body></html>

