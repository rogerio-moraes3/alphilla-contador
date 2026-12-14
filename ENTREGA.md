# Alphilla Contador · relatório técnico de desenvolvimento

14/12/2026 · Implementação e validação por Codex · Revisão local em Windows

**Decisão de entrega.** A revisão está disponível para avaliação interna no worktree `alphilla-pwa-v2`, branch `dev/alphilla-pwa-v2`, base `cb1bd6e`. Não houve publicação, envio de commits, compra real, ativação de pagamento, anúncio ou uso de créditos pagos. A [versão pública](https://rogerio-moraes3.github.io/alphilla-contador/) continua sem autenticação ou venda. Os recursos abaixo pertencem ao ambiente local.

## O que mudou e como foi testado

| Requisito | Arquivos principais | Evidência executada |
| --- | --- | --- |
| Registro e navegação | `public/app.js`, `index.html`, `style.css`, `settings.js`, `history.js` | `tests/ux_v2.py` abriu os relatórios dos dois botões do rodapé, conferiu totais e listas, filtrou, editou, excluiu e voltou para os rascunhos de corrida e despesa. As abas de cima continuam registrando. O subtotal de Particular continuou correto após editar e remover, sem alteração do cálculo ou da cor. |
| Jornada opcional | `public/shifts.js`, `ui.js`, `db.js` e `settings.js` | No mesmo teste, fechou a tela com jornada aberta, retomou offline, atravessou o ano de 23h58 a 01h13 e exibiu 75 minutos. Exercitou início concorrente, restauração, proteção contra sobreposição e corridas sem jornada. |
| Registro, histórico e tema | `public/db.js`, `history.js`, `app.js`, `settings.js` | `tests/smoke.py`, `theme.py`, `history.py`, `db.py` e `history.test.mjs` cobriram os modos de registro, as quatro plataformas, despesas, calendário, metas, edição, filtros e médias, tema após recarga e JSON antigo. |
| Proteção e troca de origem | `public/backup.js`, `settings.js`, `db.js` e `sw.js` | `tests/backup.py` e `ux_v2.py` verificaram arquivo completo e por período, valor zero e ausente, IDs, datas, truncamento, colisão, alteração concorrente, cópia anterior e diária, conferência por SHA-256, cota simulada de 1 KiB e duas origens locais. |
| Direito de uso | `server/commercial.mjs`, `provider-fixture.mjs`, `dev.mjs` | `tests/access.test.mjs` validou 13 casos com registro canônico de pedido simulado e contas fictícias. Inclui ativação, quatro rotas de compra, preço, titularidade, referência, aprovação tardia, reenvio, reinício, estornos e recuperação. |
| Integração do laboratório | `public/access.js`, `lease.js`, `account.js`, `app.js` e `db.js` | `tests/access_ui.py` validou o simulador em loopback, bloqueios, assinatura e relógio, múltiplas abas, Pix, expiração, renovação, logout e recuperação em outro perfil. Não observou chamada comercial durante o lançamento. Exportação CSV, JSON e restauração funcionaram após expirar. |
| Peso e resposta | `public/sw.js`, `app.js`, `settings.js` | `tests/compare.py` e `licensed_perf.py` mediram o caminho inicial e a resposta offline. A oferta de instalação anterior ao carregamento do menu foi simulada em `ux_v2.py`. |

**Resultados finais.** Passaram 18 de 18 testes Node, cinco de histórico e 13 comerciais. As sete suítes de navegador acima e os dois ensaios de desempenho concluíram. O Node 22.20 emitiu aviso de que o SQLite nativo é experimental. Uma execução inicial teve demora e falha de conexão ao preparar o cache da base local. A fila do servidor de testes foi ampliada e o HTTP local passou a usar conexões persistentes. A execução seguinte passou, incluindo a atualização da base antiga. Os comandos estão no [README](README.md). Confira as saídas do [Node](evidence/node.txt) e do [Chromium](evidence/browser.txt).

## Carga e resposta antes e depois

O teste comparou a versão estática de `cb1bd6e` e a revisão estática local, com os arquivos públicos servidos por HTTP em loopback. A aplicação comercial simulada é exercitada separadamente. As duas versões usam dados fictícios e perfis novos. Foram cinco perfis por versão em Chromium 143.0.7499.4, emulação móvel 360 × 800 px, toque, fuso de São Paulo, CPU com fator de desaceleração 4. Cada perfil realizou 20 cliques de adição offline. A contagem e o banco foram conferidos, seguidos de outra recarga. O navegador não recebeu dados adicionais do servidor durante esse trecho.

| Medida | Base | Revisão local |
| --- | ---: | ---: |
| Arquivos JS, CSS e HTML, sem compressão | 83.088 B em 10 | 120.868 B em 15 |
| Inventário público completo, sem .nojekyll | 113.284 B em 15 | 151.064 B em 20 |
| Corpos dos 8 recursos iniciais, Resource Timing | 60.464 B | 55.585 B |
| Transferência inicial relatada pelo navegador | 62.864 B | 57.985 B |
| Corpos servidos até concluir o cache, com repetições | 173.748 B em 23 respostas | 192.019 B em 26 respostas |
| Abertura fria até o contador habilitado, mediana | 317,1 ms | 315,9 ms |
| Recarga offline até o contador habilitado, mediana | 81,3 ms | 82,8 ms |
| Clique até atualização do contador, mediana | 7,7 ms | 10,6 ms |
| Clique até atualização, percentil 95 | 15,8 ms | 16,4 ms |
| Clique até atualização, maior observação | 18,3 ms | 19,8 ms |

A carga inicial em bytes de conteúdo caiu 8,1% ao adiar Configurações. O volume servido até a preparação offline cresceu 10,5% e o tempo mediano de resposta aumentou 2,9 ms. O inventário inclui os módulos do simulador. A versão estática não os coloca no cache. A cópia diária é agendada fora do toque e usa um Worker. A verificação do direito local ocorre sem aguardar um servidor. Os números de HTTP local não representam consumo de plano de dados ou tempo em 4G. A API de desempenho estima parte do custo dos cabeçalhos. Não foi medido o tempo até a pintura física do visor. As diferenças pequenas entre tempos não estabelecem vantagem estatística.

**Histórico longo e licença.** Em um perfil separado com autorização de teste assinada, a base recebeu 43.800 corridas sintéticas distribuídas em 1.095 datas. Após recarga sem rede, outras 40 corridas foram registradas e persistiram. O clique até a atualização levou 11,35 ms na mediana, 15,3 ms no percentil 95 e 16 ms no máximo. A escrita continuou disponível um minuto antes do vencimento e foi bloqueada na fronteira. O ensaio exclui o tempo da importação e da criação da cópia diária. É um teste de uma base individual, sem usuários simultâneos.

Os arquivos [comparação bruta](evidence/benchmark.json) e [teste autorizado](evidence/licensed.json) preservam as amostras. A comparação inclui os hashes dos arquivos. A suíte funcional também mediu 188 ms da criação de uma aba à visibilidade do contador offline e mediana de 16 ms em 15 registros. Essa medição inclui outras etapas e não deve ser misturada à comparação acima.

## Escopo da validação

- A tela principal passou sem rolagem em 320 × 568, 360 × 640, 360 × 720, 360 × 800 e 412 × 915 px. O rodapé também passou em 393 × 873. O teste de área útil reduzida simula o teclado. Manifesto, ícones, cache e critérios de instalação foram avaliados no Chromium.
- O banco de versão 3 preserva as tabelas anteriores e acrescenta jornadas. O usuário pode registrar corridas sem iniciar jornada. Duração usa instantes absolutos, datas de trabalho usam o calendário local. O histórico da jornada usa a data local do início.
- A cópia diária depende de uso, tempo disponível e cota. É mantida uma cópia diária e outra anterior à última restauração, ambas no mesmo aparelho. O registro de download, a verificação do último arquivo completo e a declaração de armazenamento externo são eventos distintos. Um hash não prova que há uma cópia externa. Dados exportados ficam legíveis. O limite de restauração é de 32 MiB por arquivo. A cópia de segurança prévia do conjunto atual também precisa caber nesse limite e no armazenamento. Homologar bases maiores antes de distribuir.
- O campo de jornadas é opcional em JSONs antigos. O CSV serve às planilhas, enquanto o JSON transfere o histórico. ZIP é apenas a embalagem do material de divulgação. Não há importação de ZIP no aplicativo.
- Os testes usaram navegadores de computador com tela, relógio e conectividade controlados. Não houve teste em Redmi 13C, HyperOS, Gboard, Safari ou iPhone físicos. Não houve teste de carga de internet ou de milhões de contas.

## O que impede vender hoje

1. **Hospedagem e dados.** Os [limites do GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits) restringem o uso comercial proposto. Escolher hospedagem e origem definitivas, testar CDN, cache e reversão. O [armazenamento do navegador](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria) é separado por origem. O redirecionamento por si só não transfere o IndexedDB.
2. **Conta e privacidade.** A seleção de Ana, Bia ou Caio só representa contas fictícias. Homologar identidade e titularidade reais, recuperação, proteção de sessão, envio de códigos, cotas, autorização por linha e rotação de chaves. Não há projeto Supabase provisionado para esta entrega. O laboratório usa SQLite em loopback. Contas no mesmo perfil compartilham a base local de lançamentos. A separação desejada para aparelhos compartilhados precisa ser definida antes da comercialização.
3. **Cobrança e atendimento.** O teste é de 168 horas sem cartão ou débito automático. Basic de R$ 19,90 e Premium direto de R$ 29,90 são propostas internas. A troca para Premium durante a escolha Basic custa R$ 24,90 no total. O adicional posterior de R$ 10,00 exige comprovação de Basic ativo na mesma conta antes de tentar pagar e na confirmação. Os três caminhos chegam ao mesmo Premium. A cobertura local não substitui confirmar o contrato real de webhook e API da Cakto, a identificação das ofertas e do comprador, a reconciliação e o atendimento a pedidos em revisão. Não vender Premium sem benefícios distintos homologados. Consulte [o contrato de teste](server/README.md).
4. **Prazos offline.** O laboratório usa uma concessão paga renovável de até 30 dias como decisão provisória. A licença simulada continua vitalícia. Verifica a assinatura localmente ao recuperar a autorização e confere o prazo em memória antes das operações. Revalida em segundo plano quando possível. Um estorno offline demora até a reconexão ou o vencimento local para bloquear o aparelho. O relógio e o código em um navegador sob controle do usuário não são invioláveis. A recuperação do acesso não recupera os lançamentos.
5. **Escala e comunicação.** Fazer testes de pico aprovados para conteúdo estático, autenticação, entrega de códigos, pedidos e filas de suporte. Orçar operação e reembolsos. Definir termos, retenção, privacidade, consentimento e monitoramento mínimo antes de instrumentar uma campanha. Não foram instalados rastreadores. Recursos comerciais, recordes, compartilhamento, desafios e Pro não integram a oferta pública. Os critérios estão no [PRD](PRD.md).

## Transferência de dados a validar nos aparelhos reais

1. Manter o site anterior acessível, orientar a pausa dos lançamentos e guardar JSON completo fora do aparelho. Anotar datas, contagens, totais, metas e tema. Confirmar que o arquivo está íntegro e acessível.
2. Abrir o destino no navegador do sistema. Fazer cópia de segurança de qualquer dado já gravado no destino e revisar o resumo antes da substituição. Nunca importar sobre dados novos sem reconciliá-los.
3. Após a importação, reexportar e comparar IDs, datas, valores, inclusive ausentes, despesas, preferências, metas e jornadas. Verificar consulta offline, reinstalação e restauração independente da conta.
4. Se houver divergência, interromper a troca e preservar ambas as origens e os arquivos. Não apagar dados da origem. Preparar um retorno que abra o esquema 3. Repor diretamente o código antigo que abre o esquema 2 pode falhar. Os testes de migração cobrem apenas duas origens locais e dados sintéticos.
