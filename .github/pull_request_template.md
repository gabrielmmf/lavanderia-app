Spec: <!-- docs/specs/NNN-slug, ou "nível 0/1, sem spec" -->

## O que muda

<!-- Descreva em uma ou duas frases, do ponto de vista de quem usa o app. -->

## Critérios de aceite

<!-- Apague em nível 0 e 1. Uma linha por critério, com o teste que o prova. -->

| Critério | Provado por |
| -------- | ----------- |
| AC-001 | `src/...test.ts` |

## Fora de escopo

<!-- O que um revisor poderia esperar e não vai encontrar. -->

## Como validar

<!-- Passos no preview, ou "coberto pelos testes X e Y". -->

## Capturas de tela

<!-- Mudança de tela: arraste as capturas aqui (antes e depois, se ajudar), ou
     escreva "sem mudança de tela". Ninguém julga uma tela pelo diff. -->

## Checklist

- [ ] `npm run verify` passa localmente (lint, tipos, testes, build)
- [ ] Há testes cobrindo o comportamento novo ou o bug corrigido
- [ ] Há um changeset (`npm run changeset`) descrevendo a mudança
- [ ] Se mexi no `schema.prisma`, gerei a migration (`npm run db:migrate`) e ela é aditiva
- [ ] Se há spec, ela ainda descreve o que esta branch faz
- [ ] Exceção a um artigo da constituição está registrada no plano
- [ ] Se adicionei variável de ambiente, ela está no `.env.example` e na Vercel nos ambientes necessários, como **Config** (nunca Secret: o build no runner não lê variável sensitive)

## Migrations

<!-- Marque uma opção -->

- [ ] Não há migration neste pull request
- [ ] Há migration e ela é **aditiva** (só adiciona coluna/tabela, ou torna coluna opcional)
- [ ] Há migration **destrutiva** — descreva abaixo o plano em duas etapas

<!--
Migration destrutiva (DROP COLUMN, RENAME, NOT NULL em coluna existente) não pode
ir num único pull request: as migrations rodam antes do deploy, então o código
antigo continua no ar por alguns segundos com o schema já alterado.
Ver docs/DEPLOY.md.
-->
