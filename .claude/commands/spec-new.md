---
description: Entrevista o usuário e escreve a spec de uma feature ou correção
argument-hint: <slug>
---

# /spec-new

Crie a spec `$ARGUMENTS` em `.docs/specs/AAAAMMDD-<slug>/` (data atual). O slug é kebab-case e começa por verbo, como `adicionar-fonte-gog`. Sem slug, proponha um a partir do pedido.

1. **Entreviste o usuário** aqui na conversa. Leia antes o código envolvido, para perguntar só o que ele não responde: objetivo, comportamento esperado, casos de borda e o que fica fora.
2. **Lance o agente `spec-writer`** com o caminho da pasta, os requisitos e as respostas. Se ele devolver perguntas, leve ao usuário e relance com as respostas.
3. **Lance a revisão** com um agente novo, sem o contexto desta conversa:

   ```
   Leia .docs/specs/<pasta>/spec.md e o CLAUDE.md. Aponte ambiguidade, requisito não testável,
   palavra vaga (rápido, intuitivo, adequado etc.) e critério de aceitação não verificável. Diga também
   se a spec deixa claros, quando aplicável, o tratamento de prazos no horário de Brasília, a falha de
   uma fonte e a compatibilidade com o JSON já guardado no KV. Não edite nada.
   Liste o que você pulou, o que falhou e o que assumiu sem checar.
   ```

4. **Reporte os achados.** A decisão de ajustar ou aceitar é do usuário.
5. **Depois da decisão**, lance o `spec-writer` para aplicar os ajustes e gerar `tasks.md` e `verification.md`.

Não implemente nada neste comando.
