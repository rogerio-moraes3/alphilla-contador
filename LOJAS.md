# Distribuição futura · 14/12/2026

**A prioridade continua sendo a PWA.** Não houve cadastro, pagamento ou submissão. O aplicativo atual tem manifesto standalone e ícones. Ainda precisa de testes físicos de instalação, retomada, teclado, backup e atualização em Android e iPhone. Standalone oculta a barra do navegador quando instalado e suportado. As barras do sistema podem permanecer visíveis.

## Google Play

Preparar distribuição Android assinada em [Android App Bundle](https://developer.android.com/guide/app-bundle), validar domínio, requisitos de API e testes na conta da empresa. Preparar ficha, classificação, suporte, política de privacidade e [Segurança dos dados](https://support.google.com/googleplay/android-developer/answer/10787469?hl=pt-BR). Para desbloquear funcionalidades digitais, prever Google Play Billing e itens de compra única. Só adotar outro caminho após confirmar elegibilidade regional e adesão nos [termos de pagamentos](https://support.google.com/googleplay/android-developer/answer/9858738?hl=pt-BR).

## App Store

Preparar conta, assinatura e build iOS, testes em aparelho e revisão. Uma simples embalagem do site corre risco de recusa pela regra 4.2. Prever compras não consumíveis, restauração e conferência de transações para funcionalidades digitais conforme [regras 3.1 e 4.2](https://developer.apple.com/app-store/review/guidelines/). Verificar exceções e links externos por território antes de exibir uma oferta. Declarar [privacidade](https://developer.apple.com/app-store/app-privacy-details/), oferecer suporte e, ao criar contas, prever sua exclusão.

## Licença

Validar compras no servidor, associar à conta e à origem da transação e tratar reembolsos, duplicação e troca de aparelho. Não presumir que Cakto, licença web ou preços promocionais sejam aceitos nas lojas. Evitar nova cobrança de um direito já reconhecido. Manter exportação e restauração de JSON e testar transferência entre navegador e aplicativo nativo, que podem usar armazenamentos separados. Revalidar regras e custos antes de cada submissão.
