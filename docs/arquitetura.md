# Arquitetura: lavanderia-app

App Next.js de agendamento das três máquinas da lavanderia do Studio 733, usado
pelos moradores no celular e pela administração do prédio em `/admin`. Roda na
Vercel e guarda tudo num Postgres do Neon. O código só chega à produção pelo
GitHub Actions.

```mermaid
flowchart LR
  morador([Morador]) --> app["lavanderia-app<br/>Next.js 16 na Vercel (gru1)"]
  admin([Administração]) -->|senha única| app
  app --> db[("Postgres 17<br/>Neon sa-east-1")]
  app -. desligado desde 19/08/2026 .-> push["Web Push<br/>(VAPID)"]
  cron["cron-job.org e<br/>Actions agendado"] -. desligado .-> app

  subgraph entrega [Entrega]
    pr[Pull request] --> ci["CI: lint, tipos, testes,<br/>build, migrations"]
    pr --> preview["Preview na Vercel +<br/>branch preview/pr-N no Neon"]
    merge[Merge na main] --> release["Release: changesets → migrations<br/>→ deploy → smoke test"]
    limpeza["Limpeza semanal"] --> preview
  end

  release --> app
  preview -. branch criada a partir de .-> db
```

## Componentes

| Componente | Onde roda | Dono dos dados |
| ---------- | --------- | -------------- |
| App (páginas e rotas de API) | Vercel, projeto `lavanderia-app` | Neon, projeto `lavanderia733` |
| Banco | Neon, branch `production` | o próprio |
| Notificações push | ciclo em `/api/cron/notifications`, hoje desligado | tabela `PushSubscription` |
| CI e deploy | GitHub Actions (`.github/workflows/`) | não guarda dados |

## Ambientes

| Ambiente | URL | Banco |
| -------- | --- | ----- |
| Produção | https://lavanderia-app-two.vercel.app | branch `production` |
| Preview | link no comentário do PR | branch `preview/pr-N`, copiada de produção e apagada ao fechar o PR |
| Local | http://localhost:3000 | branch pessoal no Neon |

## Decisões que valem saber

- **Sem login para moradores** e senha única no painel, que falha fechado.
  Constituição, artigo 1.
- **Notificações desligadas** para o compute do Neon conseguir dormir; o cron de
  5 minutos esgotava a cota no dia 17. Constituição, artigo 3, e
  `docs/DEPLOY.md`.
- **Auto-deploy da Vercel desligado** (`vercel.json`): o build roda no runner, e
  por isso nenhuma variável pode ser `sensitive` (Secret). O CI reprova.
