## Complemento V3 · laboratório local

O cliente conta com recordes e compartilhamento offline no Premium e no teste ativo. Desafios usam POST /api/challenge com sessão, consulta explícita e grupos por convite. Prazos pelo calendário de Brasília. O participante confirma o total manual, limitado à meta. Não há envio de extrato. Convites de homologação valem no servidor local. Para uso externo são necessários domínio HTTPS, identidade real, limitação de requisições, regras de retenção e gestão de convites. Seleção de conta fictícia não protege identidade. Operações em um perfil compartilham os registros locais.

`cakto.mjs` é um adaptador inativo. Verifica [assinatura, segredo e prazo do evento](https://docs.cakto.com.br/conceitos/webhooks), calcula chave de repetição e prepara [consulta de pedido](https://docs.cakto.com.br/api-reference/orders/retrieve). Falta um resolvedor confiável da associação entre conta, loja, oferta, seleção, referência opaca e pedido. Não conceder acesso sem essa associação. Não tratar Pix expirado como prova definitiva de falha. Antes de qualquer ativação conectar autenticação do servidor, persistir eventos, reconciliar repetições e estados tardios e integrar o resultado à licença. O laboratório usa exclusivamente o provedor fictício. A [documentação de ambientes](https://docs.cakto.com.br/conceitos/ambientes) separa o evento sintético de uma validação real.

No cofre do servidor, prever CAKTO_CLIENT_ID, CAKTO_CLIENT_SECRET, CAKTO_WEBHOOK_SECRET e a identificação interna CAKTO_MERCHANT_ID. Para cada código BASIC_DIRECT, PREMIUM_DIRECT, PREMIUM_POPUP e BASIC_TO_PREMIUM, mapear CAKTO_<código>_PRODUCT_ID, _OFFER_ID e _CHECKOUT_URL. Confirmar os endereços HTTPS de retorno e webhook. Não versionar valores, tokens, registros financeiros ou dados de comprador.

# Servidor local de testes do Alphilla Contador

Esta parte do projeto demonstra as regras de autorização da versão em desenvolvimento. Use apenas contas, compras e lançamentos fictícios. O simulador não possui conector de pagamentos nem envia códigos por e-mail. Nenhum pedido de teste tem valor comercial.

## Execução no computador

A partir da raiz deste worktree, com Node 22.20 ou superior e o módulo nativo `node:sqlite`, execute os comandos separadamente.

```sh
node --test tests/access.test.mjs
node server/dev.mjs 8787
```

Abra o endereço local exibido no terminal e entre em **Configurações → Acesso e planos**. Escolha Ana, Bia ou Caio para começar sem licença. A conta de teste vencido já foi ativada oito dias antes da inicialização do banco fictício. O primeiro carregamento e a entrada na conta não ativam o teste. A ativação depende de um comando explícito.

A porta `0` escolhe uma porta disponível. Mantenha a mesma porta para reencontrar o IndexedDB e o cache no navegador. O servidor guarda um SQLite na pasta temporária `alphilla-simulador-v2` do sistema. Para ensaios independentes, defina `ALPHILLA_DEV_DIR` com outro diretório local vazio **fora do repositório** e use um perfil descartável de navegador. A pasta contém a chave privada de desenvolvimento, por isso não deve ser compartilhada. A limpeza da pasta temporária pode apagar a simulação.

O CLI escuta somente em 127.0.0.1. O servidor recusa o modo de produção, injeta no HTML as marcas de laboratório e uma chave pública, diferencia o cache por chave e responde à API com `Cache-Control: no-store`. A publicação de arquivos estáticos não habilita o laboratório. Não exponha a porta via túnel ou proxy.

## Contrato local

O servidor aceita JSON de mesma origem em cada POST, com corpo `{}` onde não houver parâmetros. Campos adicionais são recusados. Os identificadores de conta apenas selecionam perfis de ensaio. Isso não comprova identidade no mundo real.

| Rota | Uso |
| --- | --- |
| GET /api/access | Devolve estado e concessão atual da sessão ou SIGNED_OUT. |
| GET /api/key | Disponibiliza a chave pública. O navegador confere as assinaturas com a chave presente no HTML. |
| POST /api/login | Recebe `account` entre `ana`, `bia`, `caio` ou `expirada`. Substitui o cookie anterior por uma sessão aleatória revogável. |
| POST /api/logout | Revoga a sessão atual e expira o cookie. |
| POST /api/trial | Cria a ativação por conta e produto uma única vez pelo relógio UTC do banco. |
| POST /api/restore | Recalcula o direito vigente para a conta autenticada. O histórico pessoal é restaurado separadamente por JSON. |
| POST /api/basic | Gera uma seleção opaca, válida por 15 minutos e consumível uma vez na mesma conta. |
| POST /api/intent | Recebe `route` e, quando necessária, `selection`. Devolve referência opaca, rota, valor em centavos, moeda e vencimento. |
| POST /api/simulate | Muda o pedido fictício da conta usando `reference` e `status`. Os valores aceitos são pending, approved, failed, refunded e chargeback. Não existe saída para pagamentos reais. |

A resposta de acesso traz `account`, `state`, `server_now`, `trial_end`, `lease`, `publicKey`, `dev` e `lastIntent`. A simulação também traz `result`. Os instantes usam milissegundos UTC desde 1970. Os cookies duram 30 dias, têm HttpOnly, SameSite=Strict e caminho /api. O SQLite guarda o hash de cada sessão. Em produção, exigir HTTPS, cookies Secure, proteção de sessão e autenticação efetiva.

O servidor assina uma autorização offline temporária em JWS compacto com ES256 e assinatura P1363. O cabeçalho usa tipo ACT e versão 1. Os campos próprios da versão são `aud`, `v`, `sub`, `state`, `iat`, `exp` e `trial_end`. As datas aqui usam milissegundos, inclusive no token interno. SIGNED_OUT, NOT_ACTIVATED e EXPIRED_READ_ONLY não recebem concessão de escrita. FREE_TRIAL_ACTIVE vence exatamente 168 horas após a ativação. BASIC_LIFETIME e PREMIUM_LIFETIME renovam uma concessão de até 30 dias a cada validação válida. Esse intervalo é uma hipótese de teste. O direito comercial continua após o prazo offline. O acesso depende de revalidação quando a assinatura ou o relógio não forem confiáveis.

## Regras de compra e estorno do laboratório

| Código interno | Valor total da intenção | Prova exigida |
| --- | ---: | --- |
| BASIC_DIRECT | R$ 19,90 | Seleção Basic válida, sem licença paga. |
| PREMIUM_POPUP | R$ 24,90 | Mesma seleção válida, consumida em substituição ao Basic. |
| PREMIUM_DIRECT | R$ 29,90 | Sem licença paga ou seleção vinculada. |
| BASIC_TO_PREMIUM | R$ 10,00 | Compra Basic já aprovada e ativa na mesma conta. O pedido original fica vinculado ao adicional. |

O servidor não aceita preço, moeda, emissor, data ou identidade de terceiro definidos pelo cliente. Cada intenção dura 15 minutos e só pode haver uma pendente vigente por conta. Este prazo serve para o laboratório e não define validade comercial de Pix. No upgrade, a titularidade é conferida ao criar a intenção, antes da tentativa de pagamento simulado e novamente na entrega. O cliente pode consultar o pedido pendente após entrar novamente. Os três caminhos Premium chegam ao mesmo estado.

O adaptador fictício produz um pedido canônico independente e um aviso com identificadores autenticados por HMAC de teste. A chave desse aviso é gerada por processo. O reconciliador confere a assinatura, consulta o pedido, compara titular, referência, comerciante, produto, oferta, valor, moeda e contexto original. Duplicatas não entregam outra licença. Um pagamento confirmado no prazo pode chegar atrasado. Divergências e pagamentos fora de prazo exigem revisão antes de qualquer concessão. Um aviso tardio não reativa um pedido estornado ou contestado. O servidor registra identificadores e o resultado da reconciliação sem gravar corpos de avisos na tabela de eventos.

O reembolso do adicional preserva o Basic se a base ainda for válida. Quando a base é revogada, o adicional dependente entra em revisão. Uma recompra não religa o adicional anterior. Estornar uma compra independente não revoga outros direitos válidos. Se o teste original ainda estiver em andamento, seu prazo remanescente continua sem reinício. Aprovação só pode partir do simulador local autenticado para a conta do pedido. Redirecionamentos e parâmetros de URL não concedem acesso.

## O que falta antes de qualquer cobrança

- **Identidade e Supabase.** Implantar autenticação com titularidade verificada, persistência segura, proteção de sessões, limites de tentativas e controle de envio de OTP. Migrar as regras transacionais para o banco hospedado com políticas que impeçam o cliente de gravar direitos e acessar outra conta. Homologar recuperação e revogação. Usar gestão de segredos e rotação da chave de assinatura. O SQLite local e as quatro contas de ensaio não atendem esse papel.
- **Cakto.** Obter acesso autorizado de homologação e confirmar identificadores reais de produto, vendedor, oferta, valores e referência. Verificar documentação e formatos reais de autenticação de avisos, reconfirmação por API e idempotência. Remover as rotas de simulação e testar em ambiente isolado. O HMAC e os estados da fixture não descrevem o protocolo da Cakto. Implementar fila persistente, reconciliação periódica de Pix em aberto, tratamento de falhas e revisão operacional antes de permitir outro pedido quando o primeiro continua incerto. Validar recuperação de titularidade, cobrança única, entrega e reembolso ponta a ponta.
- **Operação.** Testar recuperação de desastres, capacidade, retenção mínima, auditoria e suporte. Nenhum dado de corrida, descrição de despesa ou backup pessoal integra esta API. Sessões no mesmo perfil compartilham o histórico local daquele aparelho. A conta comercial não fornece um cofre pessoal nem sincronização.
- **Limites offline.** Uma revogação no servidor alcança o dispositivo depois da reconexão ou no vencimento da concessão local. O navegador não oferece relógio inviolável e um programa inteiramente local não garante proteção contra modificações deliberadas. Não vender o Premium até definir e homologar benefícios próprios. Não creditar uma compra ou conversão com base no redirecionamento do comprador.

Arquivos de referência para a revisão de 14/12/2026 sobre a base `cb1bd6e`. O contrato de desenvolvimento está em `server/dev.mjs`, a política em `server/commercial.mjs`, a simulação em `server/provider-fixture.mjs` e os testes automáticos em `tests/access.test.mjs`.
