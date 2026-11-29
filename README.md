# Zera

> Aplicativo web de **controle financeiro pessoal** focado em simplicidade, privacidade e clareza total sobre suas contas. Registre entradas e saídas, acompanhe contas mensais recorrentes, controle parcelamentos e visualize o mês exato em que você **zera** suas dívidas.

---

## Principais funcionalidades

- **Contas individuais com login e senha**:
  - Cada pessoa cria seu próprio login e senha e só enxerga seus próprios dados.
  - **Login salvo automaticamente**: ao entrar pela primeira vez, sua sessão fica salva no navegador para os próximos acessos.
  - **Conta de Administrador (`admin`)**: login especial com acesso ao **Painel Admin**, permitindo visualizar qualquer conta cadastrada, criar novas contas, redefinir senhas ou remover logins (usuário inicial `admin` e senha padrão `admin123`, alterável nas Configurações).
- **Visão geral (Dashboard)**: saldo do mês e acumulado, comparativo de entradas × saídas dos últimos 6 meses, distribuição de gastos por categoria, próximos vencimentos, últimos lançamentos e curva resumida de quitação.
- **Lançamentos**: cadastro rápido de entradas e saídas agrupadas por dia, com busca textual, filtro por tipo e por categoria.
- **Contas mensais**: controle de despesas fixas recorrentes (com suporte opcional a mês de término para contratos temporários), indicador de vencimento, progresso mensal e baixa automática nos lançamentos.
- **Parcelamentos**: acompanhamento completo de compras parceladas e financiamentos — veja quantas parcelas faltam, valor restante total e projeção dos próximos 12 meses.
- **Até onde acabam as contas (`#/horizonte`)**: gráfico de área mostrando a queda mês a mês das parcelas e contratos até o mês em que tudo zera ("Livre!"), além de barras de linha do tempo individuais mostrando quando cada conta termina.
- **Privacidade e Backup**:
  - **100% local-first**: todos os dados ficam salvos no `localStorage` do seu navegador, isolados por usuário (`zera:data:<userId>`), com senhas protegidas por hash SHA-256 + salt.
  - **Modo privacidade** (tecla `P`): borra todos os valores monetários na tela.
  - **Tema escuro e claro** com persistência automática.
  - **Exportação e importação** de backup completo em `.json` e exportação de lançamentos em `.csv` (compatível com Excel e Google Sheets).

---

## Estrutura de pastas

```text
FINANCAS/
├── assets/
│   ├── favicon.svg              # Ícone vetorial do app
│   └── manifest.webmanifest     # Manifesto PWA
├── docs/
│   └── ARCHITECTURE.md          # Detalhes técnicos, modelo de dados e decisões
├── scripts/
│   └── dev-server.mjs           # Servidor HTTP local zero-dependências (Node.js)
├── src/
│   ├── css/
│   │   ├── tokens.css           # Design tokens (cores, sombras, temas claro/escuro)
│   │   ├── base.css             # Reset, tipografia e utilitários globais
│   │   ├── layout.css           # Sidebar, topbar e navegação mobile
│   │   ├── components.css       # Botões, cards, modais, formulários, gráficos SVG
│   │   └── views.css            # Estilos específicos de cada tela
│   └── js/
│       ├── config/
│       │   └── categories.js    # Categorias de entradas e saídas
│       ├── data/
│       │   └── sample.js        # Gerador de dados de demonstração
│       ├── services/
│       │   ├── auth.js          # Contas de usuários, sessão salva e perfil Admin
│       │   └── finance.js       # Regras de negócio, cálculos e horizonte de fim das contas
│       ├── ui/
│       │   ├── charts.js        # Gráficos SVG puros (barras, donut e curva de quitação)
│       │   ├── components.js    # Componentes visuais reutilizáveis
│       │   ├── dialogs.js       # Modais de cadastro, edição e pagamento
│       │   ├── forms.js         # Helpers de campos de formulário
│       │   ├── icons.js         # Ícones SVG inline
│       │   ├── modal.js         # Gerenciador de <dialog> nativo
│       │   └── toast.js         # Notificações rápidas
│       ├── views/
│       │   ├── auth.js          # Tela de Login / Cadastro + Painel do Administrador
│       │   ├── dashboard.js     # Tela: Visão geral
│       │   ├── transactions.js  # Tela: Lançamentos
│       │   ├── bills.js         # Tela: Contas mensais
│       │   ├── installments.js  # Tela: Parcelamentos
│       │   ├── horizon.js       # Tela: Até onde acabam as contas
│       │   └── settings.js      # Tela: Configurações e backup
│       ├── main.js              # Entrada da aplicação, rotas e atalhos
│       ├── store.js             # Estado centralizado e persistência
│       └── utils.js             # Formatação de moeda (centavos), datas e helpers
├── tests/
│   └── finance.test.js          # Testes automatizados com node:test
├── index.html                   # Página principal (SPA)
├── package.json                 # Scripts de execução e testes
├── LICENSE                      # Licença MIT
└── README.md                    # Documentação principal
```

---

## Como rodar localmente

O projeto usa **ES Modules** nativos do navegador e não exige `npm install` nem etapa de build.

### Com Node.js (recomendado)

```bash
npm start
```

Depois acesse **http://localhost:3000** no seu navegador.

*(Para usar outra porta: `PORT=8080 npm start`)*

### Alternativas

Qualquer servidor de arquivos estáticos funciona:
- Extensão **Live Server** no VS Code;
- Python: `python -m http.server 3000`.

---

## Executando os testes

Os cálculos financeiros e a camada de estado possuem testes automatizados utilizando o runner nativo do Node.js (`node:test`):

```bash
npm test
```

---

## Publicando no GitHub Pages

Como o Zera é uma aplicação estática sem build, ele funciona diretamente no **GitHub Pages**:

1. Suba o repositório para o GitHub:
   ```bash
   git init
   git add .
   git commit -m "feat: versão inicial do Zera"
   git branch -M main
   git remote add origin https://github.com/eudesolv/zera.git
   git push -u origin main
   ```
2. No GitHub, acesse **Settings → Pages**.
3. Em **Build and deployment**, selecione **Deploy from a branch**, escolha a branch `main` e a pasta `/ (root)`, e clique em **Save**.

---

## Atalhos de teclado

| Tecla | Ação |
| :---: | :--- |
| `N` | Abrir modal de novo lançamento |
| `P` | Ativar / desativar modo privacidade (borrar valores) |
| `←` / `→` | Navegar para o mês anterior / próximo mês |
| `Esc` | Fechar janela modal aberta |

---

## Personalizando categorias ou cores

- **Categorias**: edite [`src/js/config/categories.js`](src/js/config/categories.js) para adicionar novas categorias ou trocar cores.
- **Identidade visual / Tema**: edite [`src/css/tokens.css`](src/css/tokens.css).

---

## Licença

Distribuído sob a licença [MIT](LICENSE).
