# Alphilla Contador

**[Abrir e instalar o Alphilla Contador](https://rogerio-moraes3.github.io/alphilla-contador/)**

PWA em português para registrar corridas, despesas e metas diárias. Funciona com HTML, CSS e módulos de JavaScript nativos. Não usa conta, servidor de dados, fontes remotas ou rastreadores.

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

## Dados e recuperação

Os dados ficam no IndexedDB do perfil do navegador neste aparelho. O app solicita armazenamento persistente, sujeito à decisão do navegador. Não há sincronização. Limpar os dados do site, perder o celular ou mudar de navegador pode tornar os registros inacessíveis.

Em **Configurações → Backup e exportação**, guarde regularmente uma cópia JSON completa em local seguro, de preferência fora do aparelho. Os arquivos contêm informações em texto legível. O CSV usa UTF-8 com BOM, ponto e vírgula e vírgula decimal para planilhas.

Um JSON completo substitui lançamentos, metas e preferências. Um JSON parcial substitui apenas os lançamentos e as metas dentro das datas indicadas, inclusive nas datas sem lançamentos. O app valida o arquivo, oferece exportar uma cópia antes da confirmação e restaura em uma transação única. Uma colisão de identificadores com datas externas ao período cancela a operação.

## Desenvolvimento e testes

Use um servidor HTTP local em `localhost` para desenvolvimento ou HTTPS para instalação. Por exemplo, execute `python -m http.server 8080 --bind 127.0.0.1 --directory public` e abra `http://127.0.0.1:8080/`. Abrir o arquivo HTML diretamente não ativa o service worker.

Os testes usam Node.js 22 ou superior, Python 3 e Playwright com Chromium. As dependências de teste não fazem parte do aplicativo.

```sh
python -m pip install playwright
python -m playwright install chromium
node --test tests/history.test.mjs
python tests/db.py
python tests/history.py
python tests/smoke.py
python tests/theme.py
```

Os testes usam perfis temporários e dados sintéticos. A tela móvel, o relógio, a alternância de foco e a área disponível com o teclado são simulados. O teste de instalação verifica os critérios do Chromium, o manifesto, os ícones e o cache offline. A instalação no Android físico depende do aparelho.

## Publicação

A pasta `public/` contém o aplicativo inteiro. O GitHub Pages publica a raiz do ramo `gh-pages`. O código de desenvolvimento, os testes e as ferramentas ficam em `main`.

Quando o desenho em `public/car.svg` mudar, gere os ícones com `python tools/icons.py`. Após alterar o aplicativo, rode `python tools/version.py`, valide os testes e faça o commit em `main`. Use `git subtree split --prefix=public -b gh-pages` para atualizar o ramo de publicação e envie os dois ramos ao repositório do projeto. O cache é versionado pelo conteúdo. Após uma atualização, feche todas as janelas do app e reabra para usar a nova versão. O banco local é independente do cache.
