<?php header('Cache-Control: no-store, max-age=0'); ?>
<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="icon" href="data:,"><title>Vale Água · Monitoramento</title>
<link rel="stylesheet" href="assets/bootstrap.min.css"><link rel="stylesheet" href="assets/style.css?v=zap18">
<script defer src="assets/chart.umd.js"></script><script defer src="assets/opencv.js"></script><script defer src="assets/vision.js?v=zap18"></script><script defer src="assets/app.js?v=zap18"></script><script defer src="assets/calibrate.js?v=zap18"></script><script defer src="assets/camera.js?v=zap18"></script><script defer src="assets/geometry.js?v=zap18"></script>
<script defer src="assets/zap.js?v=1"></script>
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
<button data-page="settings" class="tech">Calibração</button><button data-page="manage" class="admin">Administração</button><button data-page="camera" class="admin">Câmeras</button><button data-page="master" id="masterNav" hidden>Admin master</button>
</nav><div class="account"><span id="account"></span><button id="logout">Sair</button></div>
</aside>
<main>
<header><div><small>RESERVATÓRIOS / <span id="crumb"></span></small><h2 id="title"></h2></div>
<div class="d-flex gap-2 flex-wrap"><select id="tank" aria-label="Caixa"></select></div></header>
<div id="notice" hidden></div>
<section id="home"><button type="button" id="clearPreview" class="btn btn-outline-primary mb-3" hidden>Encerrar simulação</button>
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
<button id="upload" type="button" class="btn btn-primary tech">＋ Analisar foto</button><input id="file" type="file" accept="image/png,image/jpeg,image/webp" hidden>
<div id="analysis" hidden><div id="candidate" class="preview mt-3"></div><p id="result"></p>
<label class="d-flex gap-2"><input type="checkbox" id="ref" checked> Guardar como referência de calibração</label>
<button class="btn btn-primary" id="save">Salvar análise</button></div></article>
<article class="panel mt-3"><h5>Reanalisar fotos salvas</h5>
<p>Aplica o algoritmo atual às fotos desta caixa usando a calibração atual. As imagens e os horários são preservados. Revisões manuais são mantidas.</p>
<button id="reanalyze" class="btn btn-outline-primary tech">Reanalisar esta caixa</button>
<span id="reanalysisStatus" role="status"></span></article>
<article class="panel mt-3"><h5>Referências</h5><div id="gallery"></div></article></section>
<section id="alerts" class="panel"><h5>Ocorrências</h5><div id="events"></div></section>
<section id="camera">
<div class="split">
<form id="camForm" class="panel" autocomplete="off">
<h5>Conexão da câmera <span id="bridge"></span></h5>
<p id="camStatus"></p>
<div class="row gx-3">
<label class="col-8">IP da câmera<input name="ip" required placeholder="192.168.1.100" inputmode="decimal"></label>
<label class="col-4">Porta<input name="port" type="number" required min="1" max="65535" value="80"></label>
<label class="col-12">Protocolo<select name="protocol"><option value="http">HTTP · Foto</option><option value="https">HTTPS · Foto</option><option value="rtsp">RTSP · Vídeo</option></select></label>
<label class="col-12">Caminho da câmera<input name="path" required list="paths" value="/ISAPI/Streaming/channels/101/picture" maxlength="500"></label>
<datalist id="paths"><option value="/ISAPI/Streaming/channels/101/picture"><option value="/cgi-bin/snapshot.cgi"><option value="/snapshot.jpg"><option value="/Streaming/Channels/101"><option value="/cam/realmonitor?channel=1&amp;subtype=0"></datalist>
<label class="col-sm-6">Usuário<input name="user" maxlength="120" autocomplete="off"></label>
<label class="col-sm-6">Senha<input name="password" type="password" autocomplete="new-password" maxlength="300"></label>
</div>
<label id="keepWrap" class="d-flex gap-2" hidden><input type="checkbox" id="keep"> Usar a senha cadastrada</label>
<p>Use o caminho de foto ou vídeo do modelo. O teste não altera a captura atual.</p>
<div class="d-flex gap-3 flex-wrap"><button disabled id="camTest" class="btn btn-primary">Testar conexão</button><button type="button" id="camToggle" class="link" hidden></button></div>
</form>
<article class="panel"><h5>Prévia da câmera</h5>
<div class="preview" style="height:320px" id="camView">Teste a conexão para ver a imagem</div>
<p class="mt-3" id="camMessage" role="status">Confira o enquadramento antes de salvar.</p>
<button id="camSave" disabled class="btn btn-primary">Salvar e ativar câmera</button>
<div><button id="camRef" hidden class="link mt-3">Guardar foto como referência</button></div>
</article>
</div>
<article class="panel mt-3"><h5>Simular captura por foto</h5>
<p>Envie uma imagem para estimar o nível com a calibração desta caixa. A simulação fica nesta tela e não altera a câmera ou o histórico.</p>
<label class="btn btn-outline-primary" for="simFile">Escolher foto para simulação</label>
<input id="simFile" type="file" accept="image/png,image/jpeg,image/webp" hidden>
<div id="simView" class="preview mt-3" hidden></div><p id="simResult" role="status"></p>
<button id="simDashboard" type="button" class="btn btn-primary" hidden>Ver resultado no painel</button>
<button id="simClear" type="button" class="link" hidden>Limpar simulação</button></article></section>
<section id="settings" class="panel"><form id="config">
<h5>Geometria e limites</h5><div class="fields" id="inputs"></div>
<button type="button" id="calcCapacity" class="link mb-3">Calcular capacidade pelo diâmetro e altura</button><h5>Escala de nível</h5>
<p>Defina as alturas a partir do fundo. O percentual e os alertas seguem esta faixa. Os litros e a coluna de água continuam em valores físicos.</p>
<div class="row"><label class="col-sm-6">0% · nível vazio (m)<input type="number" name="zero" min="0" step="any" required></label>
<label class="col-sm-6">100% · nível cheio (m)<input type="number" name="full" min="0" step="any" required></label></div>
<p id="midLevel" class="pill"></p>
<details class="mb-4" open><summary>Escolher foto vazia e foto cheia</summary>
<p class="mt-2">Selecione uma foto salva para 0% e outra para 100%. Confira a elipse sugerida em cada foto. Para corrigir, arraste um retângulo sobre a superfície da água. Aplique as fotos à curva e salve a calibração.</p>
<p>Escolha pelas miniaturas abaixo ou pelos campos de seleção.</p>
<div id="calPhotoGallery" class="cal-photo-gallery" aria-label="Fotos salvas para calibração"></div>
<input type="hidden" id="lowPic"><input type="hidden" id="highPic">
<div class="split"><div><h6>Referência de 0%</h6><canvas class="boundaryCanvas" id="lowImg" hidden></canvas><small id="lowStatus" role="status"></small></div>
<div><h6>Referência de 100%</h6><canvas class="boundaryCanvas" id="highImg" hidden></canvas><small id="highStatus" role="status"></small></div></div>
<button type="button" id="applyPics" class="btn btn-outline-primary">Aplicar elipses à curva</button></details>
<details class="mb-4"><summary>Ajustes avançados de cálculo e alertas</summary>
<p class="mt-2">Os campos abaixo são preenchidos pela configuração e pelas fotos de referência. Mantenha os valores atuais se estiver usando uma caixa cilíndrica com diâmetro constante e os limites de alerta existentes.</p>
<div class="fields"><label>Índice óptico e altura (m)<textarea name="points" required></textarea><small>O índice é a largura da água na imagem. Aplicar as fotos de 0% e 100% preenche estes pontos automaticamente.</small></label>
<label>Altura (m) e volume (L) · opcional<textarea name="table" placeholder="0 0&#10;30 150000"></textarea><small>Use uma tabela apenas se o volume variar de forma diferente da proporção da altura. Em branco, o cálculo usa a capacidade total.</small></label>
<label>Limites de alerta das entradas A e B (%)<textarea name="limits" required></textarea><small>Uma linha por entrada. Em 25 98, o sistema verifica abertura até 25% e fechamento a partir de 98%. Ajuste conforme as boias reais.</small></label></div>
<p>Nos campos de texto, use dois números separados por espaço em cada linha. Para decimais, use ponto.</p></details>
<h5>Referências de jato por câmera</h5>
<p>Escolha uma foto com jato desligado e outra com jato ligado desta câmera. Confira as imagens e salve a calibração.</p>
<div id="jetGallery" class="cal-photo-gallery"></div>
<p id="jetStatus" role="status"></p><button type="button" id="clearJet" class="link">Limpar referências de jato</button>
<h5>Áreas de detecção das entradas</h5>
<p>O sistema procura o jato entre a ponta do cano e a superfície em uma única foto. Marque cada saída A e B uma única vez na imagem da câmera. As áreas permanecem fixas em todas as fotos desta câmera. O seletor abaixo serve apenas para conferir outras fotos.</p>
<div class="d-flex flex-wrap gap-2 mb-3"><select id="pick" aria-label="Referência"></select><select id="which" aria-label="Entrada"><option value="0">Entrada A</option><option value="1">Entrada B</option></select>
<button type="button" class="link" id="clearRegions">Limpar áreas</button></div>
<canvas id="zones"></canvas><p id="zoneStatus"></p>
<p>Salvar cria uma nova versão. O histórico anterior é preservado e a tendência recomeça.</p>
<button class="btn btn-primary">Salvar calibração</button></form></section>
<section id="manage" class="split">
<article id="zapPanel" class="panel admin" hidden><h5>Notificações WhatsApp · ZapAPI</h5>
<p>Configure o template aprovado e o número que receberá os estados de abertura e encerramento dos alertas desta empresa.</p>
<form id="zapForm">
<label>Token MCP<input name="token" type="password" autocomplete="new-password" placeholder="Token ZapAPI"></label>
<small id="zapTokenHint"></small><p><small>O destinatário precisa ter consentimento registrado na ZapAPI. Use um template aprovado pela Meta.</small></p>
<label>Número destino com DDI<input name="destination" placeholder="5511999999999" required></label>
<button type="button" class="btn btn-outline-primary mb-3" id="zapFetch">Consultar templates aprovados</button>
<label>Template aprovado<select name="templateChoice" required><option value="">Consulte os templates</option></select></label>
<div id="zapVariables"></div>
<label class="d-flex align-items-center gap-2"><input name="enabled" type="checkbox" style="width:auto"> Ativar notificações</label>
<button class="btn btn-primary">Salvar ZapAPI</button> <button type="button" class="btn btn-outline-danger" id="zapDisable">Desativar envios</button><p id="zapStatus" role="status"></p>
</form><h5>Últimos envios</h5><div id="zapDeliveries" class="table-responsive"></div></article>
<details class="panel"><summary>Cadastrar caixa e câmera</summary><form id="create"><h5>Nova caixa e câmera</h5>
<p id="createTenant"></p>
<label>Nome da caixa<input name="name" required maxlength="80"></label>
<div class="row gx-3"><label class="col-sm-6">Altura (m)<input name="height" type="number" min="0.01" step="any" required></label>
<label class="col-sm-6">Diâmetro / largura (m)<input name="diameter" type="number" min="0.01" step="any" required></label></div>
<label>Capacidade (L) · opcional<input name="capacity" type="number" min="1" step="any" placeholder="Calcular pelo cilindro"></label>
<h5>Câmera associada</h5>
<div class="row gx-3">
<label class="col-8">IP da câmera<input name="camIp" required placeholder="192.168.1.100"></label>
<label class="col-4">Porta<input name="camPort" type="number" min="1" max="65535" value="80" required></label>
<label class="col-12">Protocolo<select name="camProtocol"><option value="http">HTTP</option><option value="https">HTTPS</option><option value="rtsp">RTSP</option></select></label>
<label class="col-12">Caminho<input name="camPath" value="/ISAPI/Streaming/channels/101/picture" required></label>
<label class="col-sm-6">Usuário<input name="camUser" autocomplete="off"></label>
<label class="col-sm-6">Senha<input name="camPassword" type="password" autocomplete="new-password"></label>
</div>
<p>Após cadastrar, teste a conexão em Câmeras para ativar a captura. Calibre a superfície antes de medir.</p>
<button class="btn btn-primary">Cadastrar caixa e câmera</button></form></details>
<details class="panel"><summary>Cadastrar usuário</summary><form id="user"><h5>Novo usuário</h5><label>Login<input name="login" required></label><label>Senha<input name="password" type="password" required minlength="12"></label><label>Perfil<select name="role"><option value="operador">Operador</option><option value="tecnico">Técnico</option><option value="admin">Administrador</option></select></label><button class="btn btn-primary">Criar usuário</button></form></details>
</section>
<section id="master" class="split" hidden><article id="platformPanel" class="panel" hidden><h5>Empresas da plataforma</h5>
<label>Empresa em administração<select id="tenant" aria-label="Empresa"></select></label></article>
<form id="newTenant" class="panel" hidden><h5>Nova empresa</h5><label>Nome da empresa<input name="name" required maxlength="100"></label><button class="btn btn-primary">Cadastrar empresa</button><div id="tenantToken" hidden><p>Token do coletor. Guarde agora em local seguro.</p><input id="tokenValue" readonly><button type="button" id="hideToken" class="link">Ocultar</button></div></form></section>
<footer>Vale Água · Medições ópticas estimadas <span id="version"></span></footer>
</main></div>
<dialog id="detail"><h5>Inspeção da captura <button class="link" onclick="this.closest('dialog').close()">Fechar ×</button></h5><div id="comparison"></div><div id="summary" class="table-responsive my-3"></div><button id="deletePhoto" class="btn btn-outline-danger tech mb-3" hidden>Apagar foto</button><p id="deleteStatus" role="status"></p><form id="review" hidden><div class="d-flex align-items-end flex-wrap gap-2"><label>Altura aferida (m)<input name="height" type="number" step="0.001" min="0" required></label><label>Motivo da revisão<input name="note" required maxlength="100"></label><button class="btn btn-primary mb-3">Registrar revisão</button></div></form></dialog>
</body></html>

