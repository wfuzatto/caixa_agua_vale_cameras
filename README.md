# Vale Água

Monitor de reservatórios por câmera fixa com painel em português, histórico em MariaDB/MySQL e análise de imagem local. O perfil inicial representa um reservatório de **150.000 L e 30 m úteis**.

## Empresas e reservatórios

O administrador da plataforma cadastra empresas em **Gestão** e seleciona a empresa no cabeçalho. Cada empresa pode ter várias caixas, usuários e câmeras. Cada caixa tem uma câmera associada. No cadastro da caixa, informe nome, altura, diâmetro, capacidade opcional e dados da câmera. A capacidade é calculada como cilindro quando omitida. O teste de conexão e a prévia são feitos na tela de câmeras antes de ativar a captura.

Administradores de empresa gerenciam somente os dados da própria empresa. Técnicos e operadores também ficam restritos à empresa. O token exibido ao criar uma empresa autoriza apenas o coletor daquela empresa. Configure uma instância do coletor em uma rede com acesso às câmeras de cada empresa. A empresa inicial Vale Água usa o token já configurado em local.php.

Na atualização, faça backup do banco e preserve local.php. Na raiz do projeto, com a configuração local em web/local.php, execute `php migrate-tenants.php --run` antes de publicar a nova pasta web. A migração associa caixas e usuários não administradores existentes à empresa inicial. Administradores existentes sem empresa passam a administrar a plataforma. Novos usuários criados pelo painel pertencem à empresa selecionada. A migração pode ser executada novamente.

## Operação

1. Entre no painel e escolha a caixa. Em **Fotos e análise**, selecione uma foto. A análise do navegador funciona mesmo sem o coletor.
2. Deixe marcada a opção **Guardar como referência** nas imagens de calibração. Desmarque apenas para registrar uma medição operacional atual. A hora de uma importação manual é a hora da inclusão.
3. Em **Calibração**, informe a altura e o diâmetro. Em **Calibrar os extremos com duas fotos**, selecione as fotos de 0% e 100% e arraste um retângulo ao redor da superfície de cada uma. A elipse verde representa a marcação. Aplique as elipses e salve a calibração. Use a mesma posição, zoom e enquadramento nas capturas. O botão de capacidade calcula os litros para um cilindro de diâmetro constante.
4. Selecione uma referência e desenhe primeiro a área A, depois B. Escolha trechos dos jatos antes da espuma, com água ao fundo. Verifique imagens com cada saída aberta e fechada em diferentes níveis. Sem áreas cadastradas o sistema só informa indício geral.
5. Para corrigir uma leitura da versão atual, clique na foto ou em **Detalhes** no histórico. Registre altura e justificativa. O banco mantém a leitura anterior na auditoria. Mudanças de calibração criam outra versão e preservam o histórico.
6. Em **Histórico**, clique no gráfico, filtre o período, compare dias ou exporte o histórico operacional completo em CSV UTC. As telas usam o horário do navegador. Em **Alertas**, reconhecer uma ocorrência registra o responsável. A recuperação das condições encerra o evento.

## Instalação nova

Requer PHP 8.1 ou posterior com PDO MySQL, Apache 2.4 e MariaDB ou MySQL. Bootstrap e Chart.js vêm no pacote. Antes de copiar o projeto do Git, execute `npm ci` na raiz com Node.js 20+ para preparar web/assets/opencv.js. O arquivo gerado deve acompanhar a pasta web e o coletor. O navegador processa a foto com OpenCV.js. PHP recebe a imagem JPEG compactada e os índices, valida os campos e calcula as grandezas. Use apenas operadores de confiança. O servidor não atesta a origem física de uma imagem.

- Crie um banco UTF-8 e usuário exclusivo com acesso a esse banco. Copie **config.example.php** para **web/local.php** e preencha os dados e um token aleatório de 64 caracteres. Para gerar o token, use `php -r "echo bin2hex(random_bytes(32));"`.
- Na raiz do projeto, execute `php install.php` no terminal. O instalador usa schema.sql e mostra a senha inicial do admin uma vez. É possível definir VALE_ADMIN antes da primeira instalação. Guarde os dados fora da área pública.
- **XAMPP** — copie só o conteúdo de web, incluindo .htaccess e a configuração local, para a pasta caixa_agua do htdocs. Abra http://localhost/caixa_agua/. O executável usual é C:\xampp\php\php.exe.
- **Locaweb** — publique apenas o conteúdo de web, configure credenciais específicas do ambiente e HTTPS. Se o plano não oferecer terminal, execute o instalador num banco local novo, exporte a estrutura com os cadastros iniciais e importe no banco do painel de hospedagem. Verifique suporte a .htaccess, PDO MySQL, limite de envio de 3 MB ou mais e cota de banco. Valide que local.php e core.php retornam 403 e que api.php sem sessão retorna 401. Faça backup antes de alterações.
- Não publique collector, tests, configurações locais, arquivos do Git ou instalador no diretório web. Não compartilhe senhas e tokens. O token do coletor é específico da empresa. Administradores de empresa criam caixas e usuários. Técnicos analisam imagens e calibram. Operadores consultam as caixas da própria empresa e reconhecem alertas.

## Câmeras e captura automática

Atualização de uma instalação existente — faça backup, preserve web/local.php, aplique schema.sql no mesmo banco (as tabelas usam CREATE TABLE IF NOT EXISTS), atualize a pasta web e instale o coletor atualizado. O painel usa PHP com OpenSSL. Não substitua o token ao atualizar, pois ele também protege as credenciais salvas. Guarde cópia segura dele fora do banco.

No computador da rede das câmeras, use Node.js 20+ e Python 3.10+. Execute npm ci na raiz do projeto para preparar OpenCV.js. Copie collector/example.json para collector/camera.local.json uma vez, ajustando apenas url e token. No modo painel, a origem, a caixa e o intervalo vêm do cadastro web.

    python -m pip install -r collector/requirements.txt
    python collector/panel.py collector/camera.local.json

Deixe uma instância em execução por instalação. Para reiniciar automaticamente com o Windows, o Agendador de Tarefas pode executar Python com os caminhos absolutos para panel.py e camera.local.json. O modo antigo de fonte única continua disponível em monitor.py. Não o execute simultaneamente para a mesma câmera.

1. Abra o painel como administrador via localhost ou HTTPS. Selecione uma caixa e abra **Câmeras**. Uma câmera por caixa, com várias caixas por coletor.
2. Informe IPv4 da rede privada, porta, protocolo, caminho, usuário e senha da câmera. HTTP e HTTPS usam uma foto JPEG ou PNG por requisição com autenticação Basic ou Digest. RTSP usa o fluxo de vídeo por TCP. Verifique o caminho no equipamento. Prefira uma conta somente para leitura e HTTPS com certificado válido quando disponível.
3. Clique em **Testar conexão**. Confira a imagem. A solicitação temporária mantém os dados de conexão cifrados e a prévia por até três minutos, com limpeza na próxima consulta. O teste não muda a câmera ativa. É possível guardar a prévia nas referências separadamente.
4. Clique em **Salvar e ativar câmera** para confirmar. O coletor consulta o painel a cada três segundos. A captura segue o intervalo da calibração. É possível pausar ou retomar pelo painel. Alterar o destino exige informar novamente a senha. No banco, os dados de conexão usam AES-256-GCM. A senha salva não retorna ao navegador.
5. Em **Calibração**, escolha em metros as alturas correspondentes a **0%** e **100%**. Por exemplo, com 2 m e 28 m, uma coluna de 15 m corresponde a 50%. O percentual de altura fica limitado a 0–100% e orienta os alertas. Os litros permanecem físicos, inclusive na reserva inferior. A tendência usa variação do volume físico em relação à capacidade total.
6. Se também for necessário definir a curva óptica, escolha duas fotos correspondentes às alturas marcadas e aplique a curva antes de salvar. Isso substitui os pontos anteriores no formulário. Para preservar uma curva já aferida, altere somente as alturas da escala. A calibração passa a valer para as próximas leituras.

O coletor captura uma foto por ciclo. O painel e o coletor usam o mesmo detector de nível e jato. A fila local persiste até confirmação do servidor. Após pausar ou trocar de câmera, capturas pendentes da revisão antiga são descartadas. Três imagens idênticas em ciclos consecutivos geram alerta de possível congelamento.

O painel atualiza a visão geral a cada 15 segundos nos intervalos relativos. As regras são avaliadas ao receber leituras ou consultar o painel. Para detectar indisponibilidade com painel fechado, agende também uma chamada independente por minuto a api.php?action=tick com o cabeçalho X-Collector configurado em segredo. Os alertas ficam no painel. Não há acionamento de válvulas, envio de mensagens ou controle da bomba.

## Marcações na imagem

O painel, a inspeção de fotos e a prévia da câmera mostram as regiões analisadas. Azul indica o contorno estimado da água. Verde indica fluxo visível na região, e amarelo indica ausência ou resultado inconclusivo. Sem regiões A e B delimitadas, a marcação mostra a área geral de impacto utilizada pelo detector. Configure as regiões em Calibração para acompanhar cada saída. As caixas indicam áreas de análise e não um contorno preciso dos pixels do jato.

## Método e limites

O detector usa tons de cinza, CLAHE, Canny, elipses e diferenças de textura. A cor serve apenas para classificar a imagem como diurna ou monocromática. Uma imagem monocromática pode ser analisável. A geometria marcada nos extremos orienta a busca da superfície entre as duas referências. O índice representa a largura projetada da elipse dividida pela largura da foto. A conversão de altura usa a interpolação pelo inverso do índice, como aproximação de perspectiva para câmera fixa e caixa cilíndrica. A altura física precisa das referências medidas. Sem as duas elipses, a leitura operacional fica indisponível. A análise sem calibração oferece apenas uma sugestão provisória.

Os detalhes da foto exibem modo, contraste, geometria e textura. O detector de jato procura um cano claro vindo da borda da imagem, uma faixa contínua mais clara que as laterais e uma região de impacto na água. Uma saída visível com espaço escuro até a água indica ausência de jato. Evidência ambígua, ausência do cano ou superfície não identificada deixam o fluxo inconclusivo. O fluxo geral usa os canos detectados. As entradas A e B associam as trajetórias às regiões marcadas. A foto isolada indica aparência de jato e não mede movimento ou vazão. Verifique cada entrada em campo, inclusive com reflexos, jatos fracos e saídas fechadas.

A referência chamada vazia mostra água residual e foi adotada como zero útil. A cheia representa o limite operacional. Os dois extremos fornecidos são calibração, sem validação independente da precisão. A estimativa intermediária não comprova altura real. Mudança de câmera, luz, reflexo, espuma, obstruções, água com outra cor ou geometria diferente exigem nova validação. Não há rede neural treinada. Um jato visível é evidência visual de fluxo, sem comprovar posição mecânica ou vazão. Não use como única proteção contra transbordamento ou falta de água.

O saldo em L/h usa medianas nas pontas de uma janela de 15 minutos com cobertura mínima. A margem de estabilidade é configurável em pontos percentuais. As barras de fluxo mostram tempo por amostragem. Eventos entre capturas podem escapar. Não se presume nível zero quando falta a foto.

A tabela photos mantém um JPEG por leitura inicialmente. Em manutenção por amostragem a cada envio, após dois dias preserva aproximadamente uma foto de câmera por 15 minutos até a retenção configurada. Referências e evidências de alertas permanecem. Medições numéricas e auditoria permanecem. Planeje espaço e backups. O gráfico carrega até 45 mil registros por consulta, o CSV inclui todo o histórico operacional.

Veja [testes e roteiro de homologação](QA.md).
