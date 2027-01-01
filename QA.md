# QA e homologação

## Execução

- php tests/math.php verifica extremos, tabela não linear, leitura fora da escala e tendências estável, subindo, caindo e indeterminada.
- `python tests/vision.py` verifica a geometria, a visibilidade e a análise de jato com uma única leitura por captura. Os casos sintéticos incluem cano sem água, jato, reflexo isolado, cabo e faixa interrompida. Para testar fotos privadas, execute `python tests/vision.py pasta-niveis pasta-jatos`. A primeira pasta deve conter empty.png, middle.png e full.png. A segunda deve conter off.png e on.png. O teste avalia as duas fotos de jato isoladamente, também com espelhamento, mudança de brilho e compressão JPEG.
- python tests/qa.py http://127.0.0.1/caixa_agua_qa/ acesso.local.json pasta-de-fotos exige instalação isolada com sufixo _qa, arquivo JSON com login, password e token e middle.png. Cria caixa e operador de teste. Valida autenticação, bloqueio de arquivos, calibração, duplicatas, queda, alerta, reconhecimento, exportação, imagem congelada, fila, revisão, filtro e perfis. A primeira falha de envio é intencional para testar a recuperação. Utilize uma cópia isolada do coletor com fila vazia.
- Para conferir a interface, instale Chrome e Playwright com npm install --no-save playwright. Use node tests/ui.cjs URL acesso.local.json pasta-de-fotos pasta-de-saida numa instalação de testes limpa. O roteiro cadastra referências se não existirem e confere as telas em 1440 e 390 pixels.
- O workflow QA usa MariaDB descartável e imagens sintéticas. As imagens particulares não fazem parte do repositório.

## Resultados de laboratório

O perfil fornecido foi exercitado no Windows com XAMPP, PHP 8.2, MariaDB 10.4, Chrome, Python, OpenCV e Node. A referência baixa foi mapeada para 0 m e a alta para 30 m. O índice da terceira foto ficou entre os dois extremos. A estimativa de 25,03 m é provisória. As três apresentaram sinal geral de jato. O teste de luminosidade cobre fatores de 0,85 a 1,15 e confirma separação das classes, sem afirmar precisão em centímetros.

## Homologação de campo

1. Registre câmera, iluminação e pontos fixos. Confirme a altura útil e o volume abaixo da marca mínima.
2. Compare fotos com medições simultâneas de régua ou instrumento independente, incluindo manhã, noite e níveis intermediários. Separe dias de calibração e teste.
3. Meça erro absoluto mediano, percentil 95, erro de volume e taxa de leituras válidas. Não descarte casos inconclusivos do relatório.
4. Confirme as entradas A e B isoladas, simultâneas e fechadas. Conte falsos alarmes, ausências e inconclusivos por saída, incluindo espuma residual.
5. Verifique perda de rede, enquadramento, reflexos e lente molhada. Ajuste limites de abertura, fechamento e alerta com a equipe operacional. Verifique recuperação após a reconexão.
6. Repita smoke e teste de restauração de backup na hospedagem selecionada antes de uso contínuo.

## Câmeras e escala

Para verificar empresas e isolamento, execute `python tests/tenants.py URL acesso.local.json pasta-de-fotos` em uma instalação isolada com sufixo _qa. Com Chrome e Playwright, execute `node tests/tenants.cjs URL acesso.local.json`. Os testes criam empresas, usuários e caixas de teste e verificam a separação de fotos, configurações e coletores.

Execute python tests/camera.py http://127.0.0.1/caixa_agua_qa/ acesso.local.json pasta-de-fotos com Playwright, Chrome e dependências do coletor, numa base de testes isolada sem coletor em execução. O roteiro inicia uma câmera HTTP simulada autenticada com a imagem middle.png, valida falha de senha, prévia sem leitura, armazenamento da referência, ativação, captura automática, pausa, edição, escala e layout móvel. Loopback para a câmera simulada só é habilitado no coletor de testes com URL _qa/ e test_loopback explícito.

A suíte de cálculos verifica 0%, 50%, 100%, saturação e preservação do volume com tabela não linear. A suíte de navegador também aplica duas fotos ao formulário sem sobrescrever a calibração do banco.
