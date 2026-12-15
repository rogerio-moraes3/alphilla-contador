# Alphilla Contador · homologação V3

> **Homologação V5** · Consulte [V5.md](V5.md) para preços, build e limites atuais. A documentação anterior descreve outras versões. Não publique a pasta public diretamente.

Ramo local `homologacao/contador-v3`. Veja [progresso e testes](PROGRESSO.md) e [lojas futuras](LOJAS.md). Para testar com **dados fictícios**, no PowerShell defina `$env:ALPHILLA_DEV_DIR = Join-Path $env:TEMP 'alphilla-contador-homologacao-v3'`, execute `node server/dev.mjs 8787` e abra http://127.0.0.1:8787/ no computador. A opção Configurações → Acesso e planos usa contas de simulação. Ative os sete dias para conferir o Premium e use um perfil de navegador separado para o segundo participante. Convites são locais. Nunca publique este servidor. Os preços ficam em `public/plans.js`. A publicação anterior não foi alterada.

As notas abaixo descrevem o ponto de recuperação V2. Os recursos Premium, a agenda e a verificação experimental da Cakto foram adicionados apenas na V3.

# Alphilla Contador · revisão isolada de 14/12/2026

**Somente desenvolvimento.** A branch `dev/alphilla-pwa-v2` parte de `cb1bd6e`. A publicação existente continua separada. Use o [relatório de validação](ENTREGA.md), os [requisitos](PRD.md), as [mudanças](CHANGELOG.md) e o [guia do simulador](server/README.md) para avaliar esta cópia. Nenhuma oferta está liberada para venda.

**[Abrir a versão pública anterior](https://rogerio-moraes3.github.io/alphilla-contador/)**

PWA em português para registrar corridas, despesas e metas diárias. Funciona com HTML, CSS e módulos de JavaScript nativos. A versão estática dispensa conta, servidor de dados, fontes remotas e rastreadores. O laboratório em `127.0.0.1` usa um servidor de autorização com contas e pedidos fictícios.

## Instalação no Android

Abra o aplicativo publicado no Chrome com acesso à internet. Na engrenagem, aguarde **Pronto para usar offline**. Use **Instalar Alphilla Contador** quando disponível ou a opção de instalação do menu do Chrome. Abra pelo novo ícone da tela inicial.

## Uso diário

- Em **Configurações → Tema**, toque em **Claro** ou **Escuro**. O tema muda na hora e fica salvo neste aparelho, inclusive offline. O tema padrão é o escuro.
- Com o veículo parado, toque no **+** ao lado de 99, inDrive, Uber ou Particular. O **−** remove a corrida mais recente daquela plataforma no dia, incluindo seu valor se informado.
- **Registrar valores** abre o teclado numérico para cada corrida. Informe, por exemplo, `12,50` para R$ 12,50. Uma corrida registrada sem valor fica fora do cálculo do ticket médio. Um valor explícito de R$ 0,00 é contabilizado.
- Em **Despesas**, informe o valor e, se desejar, uma descrição. O saldo é a diferença entre as receitas e as despesas registradas. Gastos ou receitas que não foram lançados ficam fora desse cálculo.
- A meta inicial é de 40 corridas. A meta opcional de faturamento começa em R$ 350,00 brutos. Cada data mantém uma cópia da meta usada naquele dia. A mudança do dia segue o relógio local do aparelho.
- Na engrenagem, consulte o histórico e toque em um lançamento para corrigi-lo. A pesquisa por descrição ignora caixa e acentos. A semana começa na segunda-feira. Dias trabalhados são as datas com pelo menos uma corrida em qualquer plataforma. As médias por dia corrido incluem o intervalo completo selecionado.
- Ocultar plataformas altera apenas os cartões visíveis. A correção de quantidade aumenta o total com lançamentos sem valor ou, após confirmação, exclui os mais recentes.

### Recursos locais em avaliação

Toque em **Receitas** ou **Despesas** no rodapé para consultar a lista e o total do tipo escolhido. Voltar retorna ao formulário que estava aberto. Os botões de cima continuam alternando as telas de registro. Em **Configurações → Jornada**, marque o início e o fim se desejar. Uma jornada aberta atravessa a meia-noite e a reabertura, sem misturar os totais de dias diferentes.

## Dados e recuperação

Os dados ficam no IndexedDB do perfil do navegador neste aparelho. O app solicita armazenamento persistente, sujeito à decisão do navegador. Não há sincronização. Limpar os dados do site, perder o celular ou mudar de navegador pode tornar os registros inacessíveis.

Em **Configurações → Backup e exportação**, guarde regularmente uma cópia JSON completa em local seguro, de preferência fora do aparelho. Os arquivos contêm informações em texto legível. O CSV usa UTF-8 com BOM, ponto e vírgula e vírgula decimal para planilhas.

Um JSON completo substitui lançamentos, metas, preferências e jornadas incluídas no formato novo. Arquivos antigos sem o campo de jornadas preservam as jornadas atuais. Uma cópia parcial substitui o intervalo escolhido, inclusive dias vazios, e mantém as preferências. A jornada pertence à data local de início. O app valida o arquivo, oferece exportar uma cópia antes da confirmação e restaura em uma transação única. Uma colisão de identificadores com datas externas ao período cancela a operação.

Nesta revisão, a cópia diária depende do uso do app, de tempo para concluir e de espaço livre. Existe também uma cópia anterior à última troca. As duas ficam no navegador. Verifique o último arquivo completo exportado e confirme separadamente se guardou uma cópia fora do aparelho. O limite de restauração é de 32 MiB. Uma cópia local ou um download solicitado não comprovam armazenamento externo.

## Desenvolvimento e testes

Use um servidor HTTP local em `localhost` para desenvolvimento ou HTTPS para instalação. Por exemplo, execute `python -m http.server 8080 --bind 127.0.0.1 --directory public` e abra `http://127.0.0.1:8080/`. Abrir o arquivo HTML diretamente não ativa o service worker.

Os testes usam Node.js 22 ou superior, Python 3 e Playwright com Chromium. As dependências de teste não fazem parte do aplicativo.

```sh
python -m pip install playwright
python -m playwright install chromium
node --test tests/history.test.mjs tests/access.test.mjs
python tests/db.py
python tests/history.py
python tests/smoke.py
python tests/theme.py
python tests/ux_v2.py
python tests/backup.py
python tests/access_ui.py
python tests/compare.py
python tests/licensed_perf.py
```

Os testes usam perfis temporários e dados sintéticos. A tela móvel, o relógio, a alternância de foco e a área disponível com o teclado são simulados. O teste de instalação verifica os critérios do Chromium, o manifesto, os ícones e o cache offline. A instalação no Android físico depende do aparelho.

## Isolamento e atualização do cache

Para o laboratório comercial, use `node server/dev.mjs 8787` em Node 22.20 com SQLite nativo e um perfil de teste exclusivo. A aplicação estática local e o laboratório devem usar portas diferentes. O laboratório aceita dados fictícios apenas. O módulo SQLite exibiu aviso de recurso experimental no ambiente testado.

A cada mudança dos arquivos públicos, execute `python tools/version.py` e teste de novo. A atualização do cache é ativada após fechar as janelas antigas. O banco local tem versão independente. Não publique a branch, o simulador ou seus arquivos de teste. Não use uma versão de retorno incompatível com o esquema 3.
