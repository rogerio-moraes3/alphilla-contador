# Histórico de versões

## 14/12/2026 · V2 local · ajustes de UX da revisão V3

Autoria de desenvolvimento e testes por Codex. Ramo local `dev/alphilla-pwa-v2` a partir de `cb1bd6e`. Cache estático `9621c83066704503`. Banco IndexedDB `alphilla-contador` na versão 3. Backup no formato 1 com campo de jornadas opcional. Aplicação anterior preservada.

- Rodapé com acesso a relatórios por tipo e navegação de retorno. Configurações e consulta detalhada passam a carregar sob demanda. Mantidos subtotais e temas.
- Jornada opcional em Configurações e migração aditiva da base.
- Verificação dos backups em Worker, lembretes, cópia local diária e anterior à restauração, recuperação e proteção contra concorrência.
- Laboratório em loopback com conta de teste, avaliação de sete dias, ofertas simuladas, controle de concessões, estorno e recuperação. Sem integrações de produção.
- Testes de regressão, comparação de desempenho, migração entre origens e teste de histórico longo com autorização offline. Consulte [a entrega](ENTREGA.md) para as evidências por requisito.

## Referência anterior · cb1bd6e

Código do [aplicativo existente](https://github.com/rogerio-moraes3/alphilla-contador/tree/cb1bd6ec7594d5a21cb86990020e4978a425008b). O ramo de publicação continua em `57d1629`. Nenhuma alteração foi enviada ao remoto.
