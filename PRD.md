# Requisitos de produto · revisão V2 com ajustes de UX de 14/12/2026

A versão de desenvolvimento prioriza a PWA em Android de entrada. As páginas de trabalho devem servir ao motorista estacionado. O laboratório comercial funciona separadamente e aceita somente dados sintéticos. Autoria da implementação e dos testes nesta revisão por Codex.

## Critérios do núcleo

1. O registro simples leva um toque. Processar o dia local, sem consultar um servidor ou exigir jornada. Preservar os quatro cartões, as cores e o subtotal existente por plataforma. Testar controles de pelo menos 48 px e tela inicial sem rolagem em retrato nas áreas úteis previstas.
2. Manter as abas superiores. No rodapé, botões identificados abrem a lista e o total de receitas ou despesas do dia, com período ajustável, filtro aplicável, edição e retorno ao rascunho anterior. O saldo continua informativo. Carregar os detalhes sob demanda.
3. Em Configurações, registrar uma única jornada aberta por vez com início, fim e duração. Preservar após fechar e virar a data. Limitar a visualização às 30 jornadas mais recentes. A entrada no histórico continua por dia civil.
4. Manter temas, CSV e JSON completo ou por período. Conferir tamanho, formato, datas, unicidade e conflitos. Exibir prévia e opção de baixar os dados atuais, guardar cópia local de segurança, conferir concorrência e só então substituir de forma atômica. Separar solicitação, verificação e declaração externa. Um JSON anterior sem jornadas mantém as jornadas do destino. O CSV cobre os lançamentos financeiros e as corridas.
5. Manter desempenho e persistência ao atualizar, abrir sem rede e adicionar rapidamente. Preservar histórico, consulta, exportação e restauração sem autorização comercial ativa. A aplicação atual continua disponível sem o simulador.

## Regras do laboratório

O servidor controla o teste por conta e produto, em UTC, com ativação explícita de 168 horas, sem cartão ou renovação automática. A licença paga é uma compra única simulada. O servidor emite autorização temporária verificável para uso offline. O prazo de revalidação de 30 dias para licenças pagas é provisório. Sem prova válida, habilitar leitura e bloquear novos lançamentos, mudanças de meta e jornada.

| Caminho interno | Total do pedido fictício | Condição de elegibilidade |
| --- | ---: | --- |
| Basic direto | R$ 19,90 | Escolheu Basic e manteve a escolha |
| Premium direto | R$ 29,90 | Escolha independente de Premium |
| Premium após Basic | R$ 24,90 | Troca durante a seleção de Basic, sem gerar a compra anterior |
| Adicional Premium | R$ 10,00 | Titular de Basic ativo comprovado antes da tentativa e novamente na entrega |

Todos os caminhos Premium resultam no mesmo direito. Um estorno deve recalcular os direitos independentes e preservar o Basic válido quando somente o adicional for revogado. O estorno da base suspende o adicional vinculado para revisão. Redirecionamento, Pix pendente e falha não concedem direitos. Impedir novas tentativas para pedidos ainda incertos. O valor do produto é independente dos valores de corridas.

## Condições de lançamento pendentes

- Homologar autenticação, recuperação, verificação de pagamentos e cancelamento no ambiente autorizado. Diferenciar os benefícios concretos de cada plano. A simulação não habilita vendas.
- Escolher hospedagem que aceite o uso comercial. Validar backup, migração entre origens e retorno com dados íntegros em Android e iPhone físicos.
- Implantar atendimento, revisão de privacidade, controle de acesso e testes de carga. Uma eventual medição de campanha deve separar teste ativado de compra comprovada. Não transferir lançamentos nem backups pessoais.
- Recordes, compartilhamento e desafios ficam fora desta entrega. Pro de R$ 39,90 permanece apenas no planejamento. Não foram criados planos Pro, pré-venda, campanhas ou novas publicações.
