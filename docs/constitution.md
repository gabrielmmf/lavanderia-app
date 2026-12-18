# Constituição: lavanderia-app

## Intenção

Deixar os moradores do Studio 733 dividirem as três máquinas da lavanderia sem
conflito e sem conversa paralela. Também deixar a administração do prédio avisar
e interditar máquinas sem depender de quem mantém o código.

## Sucesso e fracasso

- **Funcionando bem:** um morador reserva em menos de um minuto e, quando chega
  à lavanderia, a máquina está livre. Ninguém precisa abrir o código entre um
  mês e outro.
- **O pior resultado:** um morador perde a reserva, ou dois moradores ficam com
  a mesma máquina no mesmo horário, sem que o app avise ninguém. Pior que o app
  fora do ar, porque ninguém percebe até a briga na lavanderia.
- **Alcance de um deploy ruim:** moradores reais veem erro ou perdem reservas.
  Não há dinheiro envolvido.

## Artigos

Inegociáveis. Uma exceção pontual vai no registro de exceções do plano; uma
mudança permanente vira emenda abaixo.

1. **Moradores não fazem login.** O morador se identifica pelo número do
   apartamento. Autenticação nova só com pedido explícito do Gabriel; a única
   existente é a senha do painel `/admin`, que falha fechada. Uma tela de login
   para moradores custa mais do que o prédio ganha com ela.
2. **Nenhum agente altera dado de produção.** Produção recebe dados só pelo app
   e schema só pelo release, com migration aditiva. Consulta de leitura pode;
   escrita, nunca, nem para "corrigir" um registro. Um `UPDATE` errado aqui
   apaga a reserva de alguém sem deixar rastro.
3. **Nada acorda o banco por conta própria sem caber na cota do Neon.** O plano
   free suspende o compute após 5 minutos parado; qualquer cron, polling ou
   retry periódico que consulte o banco mantém o compute acordado e acaba com a
   cota antes do fim do mês. Foi o que derrubou o app em agosto de 2026. Todo
   agendamento novo que toque o banco precisa da conta de horas no plano.
4. **Regra de negócio muda só com pedido.** Limites, prazos e janelas mudam o
   que o morador pode fazer; mudar sem pedido quebra a confiança de quem já
   combinou o uso da semana. Os números vivem em `src/lib/booking-rules.ts`.
5. **Serviço externo fora do ar degrada uma função, não o app.** Sem chave
   VAPID, sem painel configurado, sem cron: o agendamento continua funcionando.
   Um build ou uma página que quebra porque um serviço opcional faltou é bug.
6. **Simplicidade.** O app está em manutenção, com zero horas planejadas. Nenhum
   serviço, banco ou camada nova sem justificativa escrita no plano; prefira o
   recurso do Next.js ou do Prisma a uma dependência a mais. Cada peça nova é
   algo que alguém vai ter que entender sozinho daqui a um ano.

## Restrições permanentes

- Plano free do Neon (cota de compute mensal) e plano Hobby da Vercel.
- Texto de interface, mensagens de erro, commits e documentação em português.
- Um mantenedor, que entra só quando algo quebra.

## Emendas

| Data       | Artigo | Mudança  | Quem          |
| ---------- | ------ | -------- | ------------- |
| 2026-12-18 | todos  | Ratificada pela organização do architect 0.9.1; derivada do histórico e do `CLAUDE.md` | Gabriel (via sessão do painel) |
