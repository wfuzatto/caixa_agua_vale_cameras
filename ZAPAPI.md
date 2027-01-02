# Notificações ZapAPI

Em Administração, o administrador da empresa informa o token MCP, o número de destino com DDI e escolhe um template aprovado. Consulte os templates para selecionar a versão e mapear as variáveis do corpo na ordem definida pela Meta. O destinatário precisa ter consentimento registrado na ZapAPI.

O token exige `mcp:connect`, `templates:read` e `messages:send`. Ele é cifrado no banco com uma chave derivada do token privado do coletor. Preserve a configuração privada `local.php` ao atualizar a instalação.

O sistema envia o mesmo template na abertura e no encerramento de cada alerta. As variáveis disponíveis são nome da caixa, tipo de alerta, estado e data. Templates com cabeçalhos ou botões dinâmicos exigem adaptação.

## Instalação e operação

1. Atualize os arquivos web e execute `zap-schema.sql` no banco existente. Uma instalação nova executa a migração pelo `install.php` via CLI.
2. Atualize `collector/panel.py` no coletor e reinicie a tarefa agendada. O coletor consulta a fila a cada 10 segundos, além do tempo de processamento. Mantenha-o em execução para despachar mensagens com o painel fechado.
3. No PHP, habilite cURL e OpenSSL e permita HTTPS de saída para `zapapi.inf.br`.
4. Configure o token e o destino de cada empresa. Ative os envios e salve.

Os alertas são avaliados conforme as regras e os intervalos de captura. Cada evento tem uma chave de idempotência estável. Falhas ficam registradas e são tentadas novamente com espera progressiva. Desativar os envios cancela os pendentes. “Aceito pela ZapAPI” indica aceitação pela Meta, sem confirmação de entrega ao aparelho.

Documentação do serviço: https://zapapi.inf.br/mcp-docs
