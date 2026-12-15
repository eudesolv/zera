# Zera

> Aplicativo de **controle financeiro pessoal** projetado com foco em simplicidade, privacidade e clareza sobre a evolução das finanças. Registre entradas e saídas, acompanhe contas mensais recorrentes, controle parcelamentos e visualize com precisão o mês em que suas dívidas serão quitadas.

---

## Principais funcionalidades

- **Contas individuais com autenticação**:
  - Cada usuário possui login e senha próprios, com acesso exclusivo aos seus registros financeiros.
  - **Sessão persistente**: após o primeiro acesso, a autenticação permanece salva no dispositivo.
  - **Perfil Administrador**: conta administrativa dedicada ao gerenciamento de usuários (listagem e remoção de contas cadastradas), sem acesso a saldos ou movimentações financeiras de terceiros.
- **Visão geral (Dashboard)**: resumo do saldo mensal e acumulado, comparativo de entradas e saídas dos últimos 6 meses, distribuição de gastos por categoria, próximos vencimentos, lançamentos recentes e projeção resumida de quitação.
- **Lançamentos**: registro ágil de entradas e saídas agrupadas por data, com busca textual e filtros por tipo e categoria.
- **Contas mensais**: acompanhamento de despesas fixas recorrentes (com suporte opcional a mês de término para contratos temporários), indicadores de vencimento, progresso mensal e baixa automática nos lançamentos.
- **Parcelamentos**: controle completo de compras parceladas e financiamentos por cartão ou à vista, exibindo parcelas restantes, saldo devedor total e projeção para os próximos 12 meses.
- **Cofrinho**: área dedicada ao controle de reservas financeiras (depósitos, resgates e meta opcional), somada ao total disponível em conta sem interferir no cálculo de despesas.
- **Horizonte de quitação ("Fim das contas")**: gráfico de área com a redução gradual de parcelas e contratos até o mês de quitação total, acompanhado de linhas do tempo individuais por compromisso.
- **Privacidade, Nuvem, Aparência e Backup**:
  - **Sincronização em nuvem**: os mesmos dados ficam disponíveis em tempo real entre computador e celular, protegidos por criptografia de senhas (`bcrypt`) e políticas de segurança em nível de linha (RLS).
  - **Personalização de aparência**: em **Configurações → Aparência**, é possível escolher a cor de destaque do aplicativo (predefinida ou personalizada) e o ícone exibido na interface (no Android, o ícone da tela inicial também é atualizado).
  - **Modo privacidade** (atalho `P`): oculta todos os valores monetários exibidos na tela.
  - **Temas claro e escuro**: alternância rápida com persistência automática.
  - **Backup e exportação**: exportação e importação completa em `.json`, além de exportação de lançamentos em `.csv` compatível com planilhas.

---

## Versão Android (APK)

O **Zera** também está disponível como aplicativo nativo para Android, utilizando exatamente a mesma base de dados em nuvem da versão web.

- **Download**: acesse a seção [**Releases**](https://github.com/eudesolv/zera/releases/latest) e baixe o arquivo `Zera.apk` para instalar no seu dispositivo Android.

---

## Atalhos de teclado (versão web)

| Tecla | Ação |
| :---: | :--- |
| `N` | Abrir formulário de novo lançamento |
| `P` | Ativar ou desativar o modo privacidade |
| `←` / `→` | Navegar entre o mês anterior e o próximo mês |
| `Esc` | Fechar a janela modal aberta |

---

## Licença

Distribuído sob a licença [MIT](LICENSE).
