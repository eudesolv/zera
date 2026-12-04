# Arquitetura do Zera

Este documento descreve como o **Zera** foi estruturado e por que cada decisão técnica foi tomada.

## Princípios

1. **Zero dependências e zero build**: HTML, CSS moderno e JavaScript (ES Modules) puros. Qualquer navegador moderno executa o projeto diretamente e qualquer serviço de hospedagem estática (como GitHub Pages) publica sem configuração.
2. **Dinheiro sempre em centavos (inteiros)**: `R$ 19,90` é armazenado como `1990`. Isso elimina erros clássicos de ponto flutuante (`0.1 + 0.2 !== 0.3`).
3. **Núcleo funcional e testável**: toda regra de cálculo financeiro vive em `src/js/services/finance.js` como funções puras sem acesso ao DOM ou `localStorage`, permitindo testes rápidos com `node --test`.
4. **Local-first e Multi-contas**: os dados pertencem exclusivamente a cada pessoa cadastrada e ficam gravados na chave isolada `zera:data:<userId>` do `localStorage` (as senhas são armazenadas apenas como hash SHA-256 + salt em `zera:users` e a sessão ativa em `zera:session`). Por questão de segurança e privacidade, o perfil `admin` apenas visualiza quem possui conta criada e pode excluir contas, sem acesso aos saldos ou dados financeiros dos usuários.

## Fluxo de dados

```text
[ Views / Dialogs ]  ──(chama ações)──▶  [ Store (src/js/store.js) ]
        ▲                                           │
        │                                     (persiste JSON)
  (re-renderiza)                                    ▼
        │                                    [ localStorage ]
        └────────────(notifica listeners)───────────┘
```

- **`store.js`**: detém o estado em memória, normaliza/valida entradas e expõe mutações semânticas (`addTransaction`, `payBill`, `payInstallment`, `undoInstallment`, etc.).
- **`services/finance.js`**: deriva visões a partir do estado bruto — saldos, séries mensais, contas aplicáveis a um mês, status de vencimento (`overdue`, `due-soon`, `pending`, `paid`), quanto falta de cada parcelamento e projeção futura de 12 meses.
- **`views/*.js`**: cada tela exporta `{ id, title, usesMonth, render(ctx), actions }`. O `main.js` gerencia a rota via hash (`#/`, `#/lancamentos`, `#/contas`, `#/parcelas`, `#/config`) e delega cliques com `data-action`.

## Vínculo entre Contas, Parcelas e Lançamentos

- Ao pagar uma **conta mensal** (`payBill`), o usuário pode optar por registrar automaticamente uma saída nos lançamentos. Esse lançamento recebe `billId` e `billMonth`. Se o lançamento for excluído ou o pagamento desfeito (`unpayBill`), ambos permanecem sincronizados.
- Ao pagar uma **parcela** (`payInstallment`), o contador `paidInstallments` avança em `1` e um lançamento vinculado (`installmentId` + `installmentNumber`) é criado. Desfazer o pagamento (`undoInstallment`) remove o lançamento correspondente e decrementa o contador.
