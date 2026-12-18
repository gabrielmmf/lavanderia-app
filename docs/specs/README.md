# Specs

Uma pasta por mudança de nível 2 ou 3: `NNN-slug/` com `spec.md` (o quê e por
quê), `plan.md` (como), `tasks.md` (tarefas) e `notes.md` (decisões durante a
implementação). As skills `/spec`, `/plan` e `/implement` do plugin architect
escrevem esses arquivos; os modelos vêm do plugin e não ficam copiados aqui.

## Níveis

O nível sai dos caminhos que a mudança toca, em `.architect.json` (`tiers`):

| Nível | Quando | O que exige |
| ----- | ------ | ----------- |
| 0 | texto, comentário, bump de dependência | nada além do commit |
| 1 | uma mudança de comportamento, fora dos caminhos de nível 3 | plano curto no PR; ids de critério nos testes |
| 2 | capacidade nova, ou 6+ arquivos em `src/` | `spec.md` + `tasks.md` |
| 3 | schema, migrations, painel admin, regras de negócio, workflows, `vercel.json` | tudo acima + rollback + aprovação do Gabriel antes de implementar |

## Ids de critério

Cada critério de aceite tem um id estável (`AC-001`). O teste que prova o
critério cita o id no nome:

```ts
it("AC-003: recusa o terceiro agendamento simultâneo do apartamento", ...)
```

`scripts/trace-check.mjs` confere nos dois sentidos: todo critério tem teste, e
todo id citado num teste existe numa spec.

## Arquivamento

Quando a spec é entregue, o release move a pasta para `archive/`
(`scripts/archive-specs.mjs`). Spec antiga na pasta principal é lida por agente
como descrição do sistema atual; por isso ela sai dali sozinha.
