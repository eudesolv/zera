# Zera

> Aplicativo web de **controle financeiro pessoal** focado em simplicidade, privacidade e clareza total sobre suas contas. Registre entradas e saídas, acompanhe contas mensais recorrentes, controle parcelamentos e visualize o mês exato em que você **zera** suas dívidas.

---

## Principais funcionalidades

- **Contas individuais com login e senha**:
  - Cada pessoa cria seu próprio login e senha e só enxerga seus próprios dados.
  - **Login salvo automaticamente**: ao entrar pela primeira vez, sua sessão fica salva no navegador para os próximos acessos.
  - **Perfil Administrador**: conta administrativa dedicada com acesso ao **Painel Admin** apenas para visualizar quem tem conta criada e apagar contas cadastradas (sem acesso ao saldo ou aos dados financeiros dos usuários).
- **Visão geral (Dashboard)**: saldo do mês e acumulado, comparativo de entradas × saídas dos últimos 6 meses, distribuição de gastos por categoria, próximos vencimentos, últimos lançamentos e curva resumida de quitação.
- **Lançamentos**: cadastro rápido de entradas e saídas agrupadas por dia, com busca textual, filtro por tipo e por categoria.
- **Contas mensais**: controle de despesas fixas recorrentes (com suporte opcional a mês de término para contratos temporários), indicador de vencimento, progresso mensal e baixa automática nos lançamentos.
- **Parcelamentos**: acompanhamento completo de compras parceladas e financiamentos — veja quantas parcelas faltam, valor restante total e projeção dos próximos 12 meses.
- **Cofrinho (`#/cofrinho`)**: seção dedicada para gerenciar depósitos e retiradas do dinheiro guardado (com meta opcional de reserva) — soma automaticamente no seu **Total em conta**, sem aparecer no total de gastos.
- **Até onde acabam as contas (`#/horizonte`)**: gráfico de área mostrando a queda mês a mês das parcelas e contratos até o mês em que tudo zera ("Livre!"), além de barras de linha do tempo individuais mostrando quando cada conta termina.
- **Privacidade, Nuvem, Aparência e Backup**:
  - **Sincronizado na nuvem (Supabase)**: acesse a mesma conta pelo computador e pelo celular em tempo real, com senhas criptografadas (`bcrypt`) e Row Level Security (RLS) ativo no banco.
  - **Personalização de cor e ícone**: em **Configurações → Aparência**, escolha a cor de destaque (predefinida ou personalizada) e o ícone do aplicativo (na versão Android, também atualiza o ícone na tela inicial do celular).
  - **Aplicativo Android (APK)**: empacotado com Capacitor e compilado automaticamente via GitHub Actions para download em [Releases](https://github.com/eudesolv/zera/releases).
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

## Versão Android (APK)

O projeto usa **Capacitor** (`android/`) para empacotar exatamente o mesmo código web (conectado ao mesmo banco **Supabase**) em um APK nativo.

- **Baixar APK pronto**: acesse a aba [**Releases**](https://github.com/eudesolv/zera/releases) do repositório e baixe o arquivo `Zera.apk` gerado automaticamente pelo workflow `.github/workflows/build-apk.yml`.
- **Sincronizar alterações locais com o projeto Android**:

```bash
npm run android:sync
```

---

## Atalhos de teclado

| Tecla | Ação |
| :---: | :--- |
| `N` | Abrir modal de novo lançamento |
| `P` | Ativar / desativar modo privacidade (borrar valores) |
| `←` / `→` | Navegar para o mês anterior / próximo mês |
| `Esc` | Fechar janela modal aberta |

---

## Licença

Distribuído sob a licença [MIT](LICENSE).
