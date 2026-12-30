---
description: Implementa as tasks pendentes de uma spec revisada e passa pelo portão de bugs
argument-hint: <slug> [Tn]
---

# /implement

Argumentos: `$ARGUMENTS`. O slug é o nome da pasta em `.docs/specs/` sem a data. Com `Tn`, implemente só essa task; sem ela, todas as pendentes.

**Pré-requisito:** `spec.md` revisado e `tasks.md` existente. Se faltar, pare e indique `/spec-new`.

1. **Lance o agente `implementer`** com o caminho da pasta e as tasks. Use `effort: high` quando a task mexer em prazo ou fuso, mudar o contrato do JSON, alterar a leitura ou a junção das fontes, ou depender de algo pendente no Contrato. Nos demais casos, não passe `effort`.
2. **Quando todas as tasks da spec estiverem implementadas, rode o portão:** lance o `bug-finder` só com o caminho da spec, em segundo plano, para o usuário testar enquanto isso. Entrega trivial (ajuste de texto) pode pular.
3. **Confira cada achado no código** e descarte o que não se sustenta. P1/P2: corrija e rode nova rodada com um agente novo. Três rodadas seguidas com P1/P2: pare e leve ao usuário.
4. **Preencha o `verification.md`**, incluindo cada rodada do portão (data, achados e destino).
5. **Pare e apresente** o resumo do diff, o roteiro de teste manual e o que os agentes pularam, falharam ou assumiram.

Não commite nem rode testes sem pedido. Quando o usuário pedir o commit, faça um por entrega e só depois marque as tasks com `[x]`.
