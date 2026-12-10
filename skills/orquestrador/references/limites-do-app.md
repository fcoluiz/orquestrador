# Limites do app que decidem o desenho

Observados na prática no app Claude desktop (aba Code), em novembro de 2026. Revalide se o app mudar.

| Limite | Consequência para o orquestrador |
|---|---|
| Uma sessão só recebe os avisos de fim de turno das sessões **que ela criou**. | A principal nunca se substitui. Se uma "(cont.)" da principal existir, os avisos continuam indo para a antiga. Filhas devem responder por `SendMessage` direto ao id da principal. |
| `start_session` com `user_asked` é **recusado** quando o turno nasceu de outra sessão ou de evento automático (task-notification, side-sessions-event). | Nesses turnos, a principal só pode propor card (`own_initiative`). Inicia o card com `proposal_id` na próxima mensagem do dono. |
| Uma filha não consegue criar sessões que a principal controle. | Filha nunca cria sessão. Pede à principal. |
| `SendMessage` pode responder "não entregue em 20 s" e mesmo assim entregar depois. | Conferir com `get_session` (`isRunning`, `lastActivityAt`). Não reenviar. |
| Mensagem para sessão ocupada fica **na fila** e roda ao fim do turno atual. | Pode mandar a próxima tarefa antes de a filha terminar; ela pega em ordem. Nunca enfileirar para uma filha que está passando o bastão: mandar só para o `dono:` atual. |
| Permissão negada numa filha (ex.: SSH, `gh pr merge`) não pode ser contornada por outra sessão. | A principal **nunca** executa a pedido da filha. Saídas: o dono aprova naquela sessão; ou a allowlist é ajustada antes. Ações que já são da principal (merge, deploy) ela faz com a própria permissão quando o **dono pede a ela**, não porque a filha foi bloqueada. |
| Uma filha pode ficar parada num prompt de permissão sem gerar aviso. | A cada rodada, a principal confere filhas sem atividade (`get_session`: `isRunning`, `lastActivityAt`) e avisa o dono qual sessão espera aprovação. |
| `archive_session` em auto mode pode voltar pedindo para repetir com o campo `session` que o hook gerou. | Repetir uma vez com exatamente o input citado. Se negar de novo, avisar o dono. |
| `archive_session` recusa sessão com tarefa em segundo plano viva. | Tentar de novo depois ou deixar para o dono pela barra lateral. |
| O arquivamento de sessões não reconhece o id curto de oito caracteres. Depois de um reinício do agent do host, pode falhar com "não encontrada" tanto pelo id quanto pelo título. | Usar o id completo ou o título exato. Se ainda falhar depois de um reinício, deixar o arquivamento para o dono pela barra lateral. |
| Arquivar sessão criada com worktree do app apaga o worktree. | Sessões com `use_worktree: false` (worktree git criado pela própria filha) não perdem nada; mesmo assim, só arquivar com PR mesclado ou trabalho já entregue. Se outra sessão passou a usar o worktree do host da sessão arquivada, ela perde a pasta: só arquivar depois do merge. |
| `start_session` com worktree do host a partir de uma branch local desatualizada pode falhar no meio e deixar o worktree travado. | Com o `main` local atrás do remoto, preferir `use_worktree: false`: a filha cria o próprio worktree a partir do remoto (`git fetch origin && git worktree add -b <branch> <pasta> origin/<produção>`). Ver a armadilha "Worktree do host nasce do `main` local". |
| Cards `own_initiative` expiram em 7 dias. | Registrar o `task_id` no estado do lote. |
| Reinício do agent do host cancela o card de pergunta aberto, e ele volta como interrupção, não como recusa do dono. | Não tratar como "não": refazer a pergunta antes de agir. |
| Falta de crédito, limite de sessão ("session limit · resets …") e reinício do app derrubam **todas** as filhas ao mesmo tempo, sem aviso à principal. | Antes de abrir várias filhas, conferir crédito e limite. A cada rodada, `ListAgents`/`get_session` em todas as filhas; a que sumiu é reaberta como v2 a partir do worktree (git status/log), não do zero. Um reinício do agent do app no fim do turno de uma filha também a para sem retomar e sem aviso imediato: ao cobrar uma filha muda há muito tempo, conferir branch, commit e relatório e, sem sinal de vida, reabrir a frente numa sessão nova a partir do relatório salvo. |
| No Remote Claude, a folga de cota só se vê pela ferramenta `plan_usage` (janelas 5 h e semanal da conta da sessão, contas da rotação, o outro provedor). Os números vêm arredondados para baixo, podem ter até ~10 min, e não contam outras máquinas. | Regra de modelo/esforço por faixa (SKILL.md, passo 6): faixas largas, nunca limiar exato. Acima de 85% sem conta com folga, a frente vai para a Fila e o dono recebe o horário do reset. |
| No Remote Claude, `SendMessage` da filha para o **id** da principal volta "not reachable", e o `ListAgents` só mostra **nomes** (`<projeto>-NN [ref]`), sem id de sessão. Visto em 2026-11-28: a filha terminou e não conseguiu avisar. O nome da principal **muda a cada reinício do host**, e a filha que manda pelo nome antigo não a acha. | O canal de reporte da filha é a **última resposta do turno**: o aviso de fim de turno sempre chega à principal, e o brief manda usar isso desde o início (resumo também no relatório). O **nome** da principal como aparece no `ListAgents` (a principal roda `ListAgents`, que mostra o próprio nome na primeira linha) vai no brief só como canal extra, para mensagem no meio do turno; depois de um reinício do host (ou do app) ele pode estar velho: se a filha precisa desse canal, a principal manda o nome novo por `send_to_session`. Visto de novo em vários lotes depois de reinícios: o aviso de fim de turno bastou como canal. |
| Aviso de bloqueio escrito só na resposta de turno da filha pode não chegar à principal. | Se a filha diz estar parada por um bloqueio que a principal não recebeu, pedir que repita o motivo na resposta seguinte. |
| No Remote Claude, filha **ociosa** não aparece no `ListAgents`, e `SendMessage` pelo id dá "not reachable": `SendMessage` só alcança subagentes e colegas do mesmo processo. Visto em 2026-11-30 ao repassar uma resposta do dono. | Principal → filha no Remote Claude (há `start_session`/`send_to_session` entre as ferramentas MCP): **sempre `send_to_session`** (`session` = id ou título exato, `prompt`). Chega à filha ociosa ou encerrada (ela é retomada) e entra na fila se estiver ocupada; a resposta vem depois como `<side-sessions-event>`. Só vale para sessões que a principal criou. `SendMessage` fica para subagentes e colegas. Se `send_to_session` falhar: subagente no worktree da frente, ou sessão nova com o brief e o relatório. |
| O Remote Claude pode cortar a filha por contexto sozinho (`CONTEXT_TOOLS_HOST_CONTINUATION=1` no ambiente): abre a sucessora no fim de um turno com o mesmo pai, cwd, modelo, esforço e modo, e arquiva a antecessora depois. A principal não é cortada. A sucessora pode não receber o brief original. | Sem card "(cont.)" para essas filhas: `bastao.md`, "Host que corta a sessão". No primeiro retorno da sucessora, reenviar a ela as regras da frente (brief). A sucessora às vezes não acha a principal nem pelo nome nem pelo id (o envio da principal para ela funciona): se o aviso dela demorar, conferir a frente pelo git do worktree em vez de esperar. |
| Sessões laterais abertas pela principal herdam o modo de permissão dela; em modo livre não aparece cartão de aprovação. | Para testar o fluxo de cartão pendente nesse modo, usar um cartão de pergunta. |
| Durante a drenagem de uma atualização do agent do host, abrir sessão responde indisponível e mensagens para filhas ficam guardadas até o reinício. | Esperar o reinício para abrir sessões; depois dele, rodar `ListAgents` de novo, porque o nome da principal mudou. |
| Criar o worktree pelo host (`use_worktree`) pode passar de 30 s numa máquina sobrecarregada, e o parâmetro de branch de base só aceita branch local (`origin/main` é recusado). | Criar o worktree à mão e abrir a sessão com `use_worktree: false`, apontando a pasta. Com worktree do host, a filha atualiza a base ela mesma (armadilha "Worktree do host nasce do `main` local"). |
| A mensagem enviada a uma filha durante o corte por contexto do host é recusada, e a sucessora não consegue mandar mensagem à principal: o resumo dela só chega no fim do turno. | Registrar a mensagem como pendente no estado e reenviar o brief e a tarefa à sucessora quando o aviso dela chegar. O brief pede sempre o relatório em arquivo na pasta de notas do lote. |
| PR aberto por uma filha pode sair como rascunho, e o merge preso ao SHA falha até ele ser marcado como pronto. | Antes do merge, conferir `isDraft` e marcar como pronto (`gh pr ready`). |
| A pasta do plugin pode mudar de nome durante um lote longo: o caminho de `metricas.mjs` anotado no estado deixa de existir, e o registro de frentes passa a recusar por falta de vínculo com a principal. | Localizar o script de novo e regravar o registro da principal (`metricas.mjs gravar`) com o caminho novo. |
| Uma filha aberta em outro modo de permissão pode ter comandos git de escrita recusados. | Abrir a substituta no mesmo modo das outras filhas, em vez de repetir a tentativa. |

## Experimental (opcional, não confirmado): continuação sem mensagem do dono

Hipótese: as regras do app abrem uma exceção à recusa acima — num turno `<side-sessions-event>`
que vem logo depois de um turno do próprio dono (ou de outro turno desses), a principal pode
iniciar uma sessão para um passo que o **dono já pediu** que rodasse em sessão própria. A recusa
observada na prática pode ter sido porque o pedido não dizia isso, ou porque o turno nasceu de
`SendMessage` de filha (que continua recusado).

Como testar sem risco (o caminho atual continua sendo o reserva):
1. No início do lote, a principal pede ao dono uma frase explícita, nas palavras dele, como
   "cada frente e cada continuação por contexto rodam em sessão própria; pode iniciá-las". Grava
   no estado em "Decisões do dono".
2. Quando houver bastão pendente e o turno for um `<side-sessions-event>`, tentar `start_session`
   com `initiation: "user_asked"` para a "(cont.)", com o mesmo brief de sempre.
3. Aceito → seguir o protocolo do bastão normalmente (gravar `dono:` etc.). Recusado → propor o
   card (`own_initiative`) como hoje. Turno nascido de `SendMessage` de filha → nem tentar: card.
4. Registrar o resultado na Retrospectiva do estado e, confirmado em dois lotes, mover para a
   tabela acima e simplificar o bastão.
