<div align="center">
  <img src="docs/assets/banner.png" alt="Zera — Controle financeiro pessoal" width="850" />
</div>

<br />

<p align="center">
  <a href="https://eudesolv.github.io/zera/"><img src="https://img.shields.io/badge/Web_App-Acessar_Zera-10b981?style=for-the-badge" alt="Web App" /></a>
  &nbsp;
  <a href="https://github.com/eudesolv/zera/releases/latest"><img src="https://img.shields.io/badge/Android-Baixar_APK-19191b?style=for-the-badge&logo=android&logoColor=10b981" alt="Baixar APK Android" /></a>
</p>

<p align="center">
  <a href="https://github.com/eudesolv/zera/stargazers"><img src="https://badgen.net/github/stars/eudesolv/zera?icon=github" alt="GitHub stars" /></a>
  &nbsp;
  <a href="https://github.com/eudesolv/zera/releases/latest"><img src="https://badgen.net/github/release/eudesolv/zera?icon=github" alt="Latest release" /></a>
  &nbsp;
  <a href="https://github.com/eudesolv/zera/blob/main/LICENSE"><img src="https://badgen.net/github/license/eudesolv/zera?icon=github" alt="License" /></a>
</p>

## Previews

| | |
|---|---|
| ![Visão geral — tema escuro](docs/assets/previews/preview_1.png) | ![Visão geral — tema claro](docs/assets/previews/preview_2.png) |
| ![Horizonte até zerar as contas](docs/assets/previews/preview_3.png) | ![Controle de parcelamentos por cartão](docs/assets/previews/preview_4.png) |

---

> [!TIP]
> **Acesse direto no navegador:** a versão web é publicada automaticamente em **[eudesolv.github.io/zera](https://eudesolv.github.io/zera/)**, sem instalação e com sincronização automática entre computador e celular.

> [!IMPORTANT]
> **Versão Android nativa:** baixe o arquivo **`Zera.apk`** mais recente em **[Releases](https://github.com/eudesolv/zera/releases/latest)**. Ele utiliza exatamente a mesma conta e banco em nuvem (Supabase) da versão web.

---

## O que o Zera resolve

O **Zera** é um controle financeiro pessoal multi-contas focado em clareza sobre o caixa atual e previsibilidade de quando as dívidas chegam a zero.

- **Visão geral**: posição consolidada (`Total em conta` + `Cofrinho`), fluxo mensal (`Entradas`, `Saídas`, `Contas do mês`, `Parcelas restantes`), gráfico comparativo de 6 meses, distribuição por categoria (dinheiro/Pix vs. cartão) e próximos vencimentos.
- **Lançamentos**: entradas, saídas e **entradas futuras agendadas** agrupadas por dia, com busca e filtros por tipo e categoria.
- **Contas mensais**: despesas fixas recorrentes (com término opcional), indicadores de vencimento, progresso mensal e baixa integrada aos lançamentos.
- **Parcelamentos**: gestão por cartão de crédito ou à vista, pagamento mensal individual, por cartão ou do mês inteiro, ocultando automaticamente o que já foi quitado no período e projetando os próximos 12 meses.
- **Cofrinho**: reserva separada dos gastos do mês, com depósitos, retiradas, transferências diretas do saldo e meta opcional.
- **Fim das contas (Horizonte)**: curva de queda mês a mês mostrando o ponto exato de **zero dívidas** e linha do tempo de encerramento por compromisso.

---

## Privacidade, nuvem e aparência

> [!NOTE]
> As contas são isoladas por usuário com hash de senha (`bcrypt`) e políticas de Row Level Security (RLS) no Supabase. O perfil administrativo gerencia apenas o cadastro de contas, sem acesso a saldos ou lançamentos de terceiros.

- **Sincronização automática PC ↔ Celular**: alterações locais são sincronizadas em segundo plano com o Supabase e atualizadas ao retornar para a aba ou aplicativo.
- **Modo privacidade** (`P`): borra todos os valores monetários e eixos dos gráficos na tela.
- **Temas Grafite e Papel quente**: alternância instantânea entre tema escuro e claro com persistência por conta.
- **Aparência personalizável**: escolha a cor de destaque e o ícone do aplicativo em **Configurações → Aparência** (no Android, também altera o ícone do launcher via `AppIconPlugin`).
- **Backup e exportação**: exportação e restauração completa em `.json`, além de exportação de lançamentos em `.csv` compatível com Excel e Google Sheets.

---

## Rodando localmente

O projeto web não utiliza bundler nem dependências de runtime — HTML, CSS e ES Modules puros.

```bash
# Iniciar servidor de desenvolvimento local (http://localhost:3000)
npm run dev

# Executar suíte de testes (Node >= 24)
npm test

# Gerar pasta estática www/ para empacotamento
npm run build:web

# Gerar ícones nativos Android e sincronizar com Capacitor
npm run android:sync
```

> [!NOTE]
> Os detalhes de estrutura de estado, cálculo em centavos inteiros e vínculo entre contas, parcelas e lançamentos estão documentados em [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

---

## Atalhos de teclado

| Tecla | Ação |
| :---: | :--- |
| `N` | Abrir formulário de novo lançamento |
| `P` | Ativar ou desativar o modo privacidade |
| `←` / `→` | Navegar entre o mês anterior e o próximo mês |
| `Esc` | Fechar a janela modal aberta |

---

## Licença

Distribuído sob a licença [MIT](LICENSE).
