# CLAUDE.md

> Lido automaticamente pelo Claude Code. Como instalar, rodar e publicar está no [`README.md`](README.md).

## Produto

**gamedeal.ga**: lista os jogos de PC e celular que estão de graça agora, com prazo no horário de Brasília. Site público, em português, sem login.

| Pasta        | O que é                                                       | Stack                                                                       |
| ------------ | ------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `src/`       | Site                                                          | Angular 22 (standalone, signals, zoneless), TypeScript 6 `strict`, CSS puro |
| `collector/` | Busca as fontes, junta repetidos e monta o JSON               | JavaScript (`.mjs`), sem dependências                                       |
| `worker/`    | Roda o coletor de hora em hora, guarda no KV e entrega o JSON | Cloudflare Worker                                                           |

```
Epic, Steam, GamerPower → collector/collect.mjs (rede) → collector/parse.mjs (regras)
  → KV (produção) ou .local-data/ (dev) → /data/free-games.json → FreeGamesService → App
```

---

## Fluxo de trabalho

- **Commit, push e deploy só quando o usuário pedir.** Nunca commitar direto na `main`: criar branch de tópico antes (ex.: `feat/filtro-por-plataforma`).
- **Commits em [Conventional Commits](https://www.conventionalcommits.org/)**, descrição em português: `<tipo>(<escopo>): <descrição>`.
  - Tipos: `feat`, `fix`, `refactor`, `chore`, `docs`, `test`, `style`, `perf`, `build`.
  - Escopo: `site`, `collector` ou `worker`. Sem escopo quando a mudança é do repositório inteiro.
  - Ex.: `fix(collector): ignora oferta da Epic sem data de fim`.
- **Testes não rodam proativamente**, só quando o usuário pedir. O build do que foi alterado em `src/`, sim.
- **Não inventar** regra de negócio, campo ou formato de resposta das fontes. Conferir na resposta real ou perguntar.

## Regras gerais

- **Idioma:** identificadores, arquivos, comentários e mensagens de log em **inglês**. Textos de tela, commits, specs e documentação em **português**.
- **Comentários** são raros e explicam o porquê, não o que o código faz.
- **Dependência nova** só com pedido ou aprovação do usuário. O coletor continua sem nenhuma.
- **Segredos** nunca entram em código, spec, commit ou log. Os locais ficam em `.dev.vars` (ignorado pelo git).
- **Formatação:** Prettier (`.prettierrc`), só nos arquivos alterados: `npx prettier --write <arquivos>`.

### Prazos e fuso horário

É a regra que mais importa: prazo errado faz a pessoa perder o jogo.

- `endsAt` é o instante exato em ISO-8601 com `Z`. `endsOn` é só o dia (`YYYY-MM-DD`), usado quando a fonte não informa uma hora confiável, e vale até o fim do dia em Brasília. Nunca converter `endsOn` em hora exata para exibir.
- "Hoje" e "amanhã" são sempre os de Brasília, nunca os de UTC nem os do navegador. No template, a data com hora usa `date` com `'-0300'`.
- A regra de expiração existe em dois lugares, que mudam juntos: `isExpired` em `collector/parse.mjs` e `isActive` em `src/app/deadlines.ts`.
- Função que depende da hora recebe `now` por parâmetro, em vez de ler o relógio.

### Contrato do JSON

O formato é montado em `collector/parse.mjs` e tipado em `src/app/services/free-games.service.ts`. Mudou um, muda o outro. O KV pode guardar por até uma hora o formato antigo, então o site novo precisa aceitá-lo.

---

## Site (`src/`)

Referência de estilo: `src/app/game-card/` (componente) e `src/app/app.ts` (estado).

- **Componentes standalone**, `inject()` em vez de construtor, `input()`/`output()` em vez de decorators, seletor com prefixo `app-`. `OnPush` já é o padrão do Angular 22, não precisa declarar.
- **Zoneless:** estado lido pelo template muda por **signal**. Campo comum alterado em `subscribe`, `setTimeout` ou `Promise` não atualiza a tela. Não usar `NgZone`.
- **Estado derivado em `computed()`**, sem cópia sincronizada à mão.
- **HTTP só no serviço** (`services/`), nunca direto no componente.
- **Regra de negócio em função pura** fora do componente, como em `deadlines.ts`.
- **Template não chama método comum para produzir valor** (interpolação, binding, fonte de `@if`/`@for`): calcular num `computed()` e ler o signal. Exceção: binding de evento (`(click)="fetchData()"`).
- **Novo control flow** (`@if`, `@for` com `track`, `@let`), nunca `*ngIf`/`*ngFor`.
- **Zero `any`.** Tipar variável, payload, parâmetro e retorno. Interfaces sem prefixo `I`.
- **CSS:** cores e fontes pelas variáveis de `src/styles.css`. Estilo próprio no `.css` do componente, até 4 kB (limite de aviso do build).
- **Tela com dados** trata carregando, erro com nova tentativa e lista vazia.
- **Acessibilidade:** HTML semântico, navegação por teclado, `aria-pressed` em botão de filtro, `role="status"`/`role="alert"` nos avisos.
- **Links para lojas** abrem em nova aba com `rel="noopener noreferrer"`. Jogo com `creditUrl` sempre mostra o crédito "via GamerPower".

## Coletor e Worker

- **Rede só em `collect.mjs`; `parse.mjs` é puro.** O mesmo código roda no Node e no Worker: em `collect.mjs` e `parse.mjs`, só APIs disponíveis nos dois (nada de `node:*`).
- **Falha de uma fonte não derruba as outras** e mantém os jogos que ela tinha no JSON anterior. Os sem prazo saem após 24 h sem confirmação (`sourceUpdatedAt`), porque podem ter voltado a ser pagos. Se todas falharem, o JSON guardado fica intacto.
- **Formato inesperado lança erro** com o nome da fonte. Nunca devolver lista vazia em silêncio: o site apagaria os jogos daquela fonte.
- **Dado externo não é confiável:** URL passa por `httpsUrl`, e campo que pode faltar tem alternativa.
- **Limite de 50 requisições por execução** no plano grátis da Cloudflare. Chamada nova entra nessa conta (ver `MAX_STEAM_DETAILS`).
- **Requisições às fontes não levam dado pessoal** (nome, e-mail, site), nem no `User-Agent`.

## Testes

- Site: Vitest, `.spec.ts` ao lado do arquivo. Avançar a tela com `await fixture.whenStable()`, nunca `fixture.detectChanges()`. HTTP com `HttpTestingController`.
- Coletor e Worker: `node:test`, `.test.mjs` ao lado do arquivo, sem acessar a rede.
- Componente ou regra nova nasce com teste, e correção de bug ganha um teste que o reproduz. Escrever não implica rodar.

---

## Spec-Driven Development (SDD)

Feature ou correção relevante (mais de um arquivo de regra, mudança no contrato do JSON, fonte nova ou bug de causa não óbvia) é documentada **antes** de implementar, em `.docs/specs/AAAAMMDD-verbo-substantivo[-complemento]/` (ex.: `20270105-adicionar-fonte-gog`). Ajuste pequeno dispensa spec.

- **`spec.md`**: o que construir. (1) Intenção e contexto, (2) Comportamento atual a preservar ou, para bug, causa raiz com evidência, (3) Requisitos e **Fora de escopo**, (4) Contrato (JSON, fonte externa, KV), (5) Arquitetura e design, (6) Critérios de aceitação verificáveis.
- **`tasks.md`**: checklist `T1`, `T2`... Marcar `[x]` só depois que o commit existir.
- **`verification.md`**: preenchido ao final. Status das tasks, roteiro de teste manual, o que ficou fora, desvios do `spec.md` (ou "Nenhum") e as rodadas do portão.

**Revisão da spec:** entre o `spec.md` e o `tasks.md`, um agente novo, sem o contexto da conversa, aponta ambiguidade, requisito não testável, palavra vaga ("rápido", "intuitivo", "adequado") e critério não verificável. A decisão de ajustar é do usuário.

**Portão antes do commit:** com a entrega implementada, rodar o agente `bug-finder` (novo a cada rodada, recebendo só o caminho da spec). Conferir cada achado no código antes de aceitar.

- P1 ou P2: corrigir e rodar nova rodada.
- Só P3 ou nada: liberado para commit. Cada P3 é corrigido, se for pequeno e seguro, ou vira limite conhecido no `verification.md`.
- Três rodadas seguidas ainda com P1/P2: parar e levar ao usuário.

**ADR:** decisão de arquitetura que vale para mais de uma spec vira um registro curto (contexto, decisão, implicações, escopo não afetado) em `.docs/adr/AAAAMMDD-titulo-curto.md`. A spec só referencia.

Quando o usuário pedir só "o plano" ou "a spec", **escrever os arquivos e não implementar**.

### Comandos e agentes (`.claude/`)

| Comando                  | O que faz                                                                               |
| ------------------------ | --------------------------------------------------------------------------------------- |
| `/spec-new <slug>`       | Entrevista o usuário, escreve o `spec.md` (agente `spec-writer`) e o manda para revisão |
| `/implement <slug> [Tn]` | Implementa as tasks pendentes (agente `implementer`), passa pelo portão e para no diff  |

O agente `researcher` explora o código sem editar, antes de spec ou implementação.

Todo briefing de agente termina com: "Liste o que você pulou, o que falhou e o que assumiu sem checar." Quem lançou o agente repassa essa lista ao usuário.

---

## Comandos de verificação

| Parte            | Build           | Testes (só quando pedido)   |
| ---------------- | --------------- | --------------------------- |
| Site             | `npm run build` | `npm test -- --watch=false` |
| Coletor e Worker | n/a             | `npm run test:worker`       |

`npm start` e `npm run fetch` consultam as fontes reais. `npm run cf:deploy` publica em produção.
