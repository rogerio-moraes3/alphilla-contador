# Alphilla Contador · homologação local · 14/12/2026

1. Auditoria concluída. Recuperação em dev/alphilla-pwa-v2 no commit 5d935b8. Diretórios limpos, sem PRs. Base pública cb1bd6e, gh-pages 57d1629, HTTP 200 e 15 arquivos conferidos. Relatórios e jornada realizada locais já existem. Faltam agenda, atualização de relatório em bordas de navegação, saldo zero, Premium e integração de pagamento. Benchmark inicial preservado no commit anterior. Próxima etapa, persistência.

2. Proteção transacional para edição e exclusão com formulário desatualizado. Mantidos esquema 3, restauração e backup. Próxima etapa, relatórios.

3. Rodapé reutiliza histórico, paginação e confirmação de exclusão. Relatório acompanha a meia-noite salvo período escolhido e recarrega após cancelar edição concorrente. Próxima etapa, agenda.

4. Agenda opcional desligada por padrão, com duração e virada de data em Configurações. Jornada realizada continua independente. JSON antigo aceito. Próxima etapa, Basic e PWA.

5. Saldo zero amarelo nos dois temas, relatório com rolagem interna e suporte declarativo iOS. Rodar regressões antes de liberar. Próxima etapa, recordes e compartilhamento.

6. Recordes derivados localmente, aviso discreto e cartão PNG com prévia e valor opcional. Premium e teste ativo, carregamento sob demanda. Testar compartilhamento físico. Próxima etapa, desafios.

7. Desafios privados no simulador local, períodos, convite, adesão e envio manual do agregado limitado à meta, empate, saída e encerramento. Sem polling. Links externos dependem de domínio e identidade reais. Próxima etapa, oferta e validação.

8. Preços e códigos internos centralizados em plans.js. Oferta exclusiva substitui Basic, upgrade exige Basic vigente. Simulador sem venda. Preparar verificação Cakto e rodar testes.

8b. Verificador inativo Cakto com assinatura do corpo cru, prazo e configuração. 18/18 testes Node e 7 suítes de navegador passaram no Basic. Próxima etapa, regressão V3 e desempenho.

9. Testes V3 iniciais passaram em Chromium e Node. Controle de consentimento e saída, consulta canônica inativa e processamento em blocos. Repetir todas as suítes e comparar com 5d935b8. Bloqueios de produção em ENTREGA.md e server/README.md.

9b. 21/21 testes Node, Chromium com 8 suítes funcionais. Medianas de 5 perfis simulados, CPU 4x. Conteúdo inicial 55.585 → 57.818 B, inventário 151.064 → 169.414 B. Fria 348,6 → 328 ms, offline 93,1 → 95,8 ms. 100 adições offline por versão, clique ao DOM 11 → 11,65 ms. Rede lenta emulada em 400 kbit/s e 300 ms, uma carga 2.304 → 2.259 ms. Evidências em evidence/*v3*. Próxima etapa, validação do laboratório local.

10. Homologação local verificada em http://127.0.0.1:8787/ no Windows, página e API retornaram HTTP 200. Não acessível em outro aparelho. Sem publicação. Veja README.md, server/README.md e LOJAS.md.

## Auditoria e entrega V3

| Função | Estado do laboratório | Evidência |
| --- | --- | --- |
| Contadores 99, Uber, inDrive e Particular, toque, subtotais existentes | 🟢 | app.js, smoke.py, v3.py |
| Receitas, despesas, bruto, saldo dos lançamentos e metas | 🟢 | db.js, history.js, 3 sinais do saldo testados |
| Lucro real com custos não lançados | 🔴 Fora do escopo | Preservar a denominação saldo |
| Histórico, persistência, backup, dois temas e uso offline | 🟢 | db.py, history.py, backup.py, theme.py |
| Relatórios nos dois botões, filtros, retorno, atualização entre abas | 🟢 | ux_v2.py, v3.py |
| Jornada realizada e agenda prevista opcional, duração e virada de data | 🟢 | shifts.js, ux_v2.py, v3.py, dev_boot.py |
| PWA instalada em Android e iPhone reais | ⚪ | Só critérios do Chromium emulado, sem teste físico |
| Trial 168 horas e licenças assinadas locais | 🟢 Simulação | tests/access.test.mjs e access_ui.py |
| Recordes de quantidade e valor com datas, cartão sem dinheiro por padrão | 🟢 Local | records.js e v3.py. Web Share simulado. WhatsApp físico pendente |
| Desafios, convites, metas, classificação, encerrar e sair | 🟡 | Dois perfis locais. Sem servidor externo ou identidade real |
| Oferta, compra vitalícia e adicional | 🟡 | 4 rotas simuladas em plans.js e commercial.mjs. Oferta contextual na tela de planos, sem página comercial pública |
| Cakto real, concessão automática real e recuperação por identidade verificada | 🔴 | Somente adaptador inativo, assinaturas e pedidos sintéticos testados |
| Pro | 🔴 | Excluído desta entrega |

Evidências no diretório evidence, arquivos com v3 no nome. Chromium 143 em Windows, 360 × 800 e CPU 4x no comparativo, sem medir pintura física. JavaScript 97.925 → 115.906 B, CSS 17.363 → 17.673 B. Heap JS mediano ao preparar o cache 2.223.952 → 2.226.580 B, sem incluir memória total do navegador. Licença de teste ativa, cinco recargas offline em 99 ms na mediana. Com 43.800 lançamentos anteriores, mais 40 corridas offline em 12,1 ms na mediana e 18 ms no máximo, sem API comercial no registro. Backup e recordes grandes fazem leituras adicionais. O limite local de restauração é 32 MiB. Dados e cópias locais permanecem no perfil compartilhado do aparelho.

Próxima etapa sob aprovação. Validar instalação, teclado, tela, consumo de bateria e compartilhamento em Redmi e iPhone. Escolher origem HTTPS comercial sem redirecionar a antiga, ensaiar exportação completa, restauração e reexportação. Homologar identidade, associação confiável da conta e pedidos, credenciais Cakto e entrega de cada licença. Validar convites entre aparelhos, retenção, suporte, privacidade e carga. Bloqueados checkout público, cobrança e publicação.

## 15/12/2026 · V6.2 · somente homologação

Base f6b669c preservada. Versão e notas em Sobre, integridade do cache, aviso adiável, preservação de formulário, PDF de receitas, recordes, medalhas, jogos e desafios por convite com envio optativo. Nova tabela friend_scores e índices apenas no D1 Preview. Reversão por nova publicação da base na mesma origem, sem apagar D1 ou IndexedDB.

Passaram 37 testes Node e fluxos Chrome locais de atualização interrompida, offline, PDF, dois participantes, jogos, recuperação P0, temas, histórico, backup, trial e bloqueio de cobranças. Repetir com python -B tests/release.py e node --test tests/*.test.mjs. Medições locais em evidence/v62.json. O teste de aviso exige novo identificador de build.

Próximo passo é conferir o alias v6 em HTTPS e os aparelhos reais. Faltam identidade comercial, recuperação sem aparelho, validação de ofertas e pedidos oficiais, entrega real e autorização do CEO. Checkout, webhook comercial e upgrade seguem bloqueados. Não migrar origem.

## 15/12/2026 · V6.3 · desafios em homologação

Base 11ba4e1, validação comercial 2c74d98 isolada. Convites por URL e fragmento legado, diálogo imediato, manifesto de instalação com convite e opção de copiar para ambientes isolados. Envio automático consentido de um total por desafio, sem linhas financeiras. Relógio do servidor, regras versionadas, confirmação, cronômetro, modos por chegada ou desempenho, empate compartilhado e histórico. O prazo é exclusivo. O resultado por tempo é consolidado na primeira consulta ou operação após o prazo, com data de corte do servidor. Os avisos são internos. Dados autodeclarados. Sem push externo.

D1 Preview atualizado uma vez com server/friends-v63.sql após friends.sql. Não reaplicar. A migração preserva pontuações anteriores em previous_score. Antes do primeiro envio automático de participantes antigos, pedir autorização. Não usar a V6.2 para escrever em competições V6.3. Em contingência, bloquear somente o envio social e preservar os bancos.

44 testes Node, Chrome local com instalação simulada em armazenamento separado, convite antigo, recusa, saída e retorno, sincronização offline e placar final. Atualização P0, backup, PDF e troca de cache. Medições em evidence/v63.json. Faltam homologação física pelo WhatsApp, Safari e Chrome instalado. Não liberar vendas.

Ajuste V6.3 após o primeiro ensaio HTTPS. Criar não pode perder o toque enquanto a lista sincroniza na reconexão. O dispositivo estava 187 s atrás do servidor. Usar a diferença do aceite para comparar lançamentos sem alterar o histórico. 45/45 testes Node e regressão Chrome local com reconexão lenta e instalação isolada. Revalidar em HTTPS.
