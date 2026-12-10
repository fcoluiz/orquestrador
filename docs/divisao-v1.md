# Contrato `orquestrador/divisao@1`

A principal grava este arquivo quando o dono aceita separar assuntos excedentes numa **principal
nova** (SKILL.md, "Dividir o lote"). A divisão serve a quem lê de fora: um host como o Remote
Claude pode mostrar um botão "Abrir como principal separada" que cria a sessão com `prompt`.
Fora de um host, o dono abre uma sessão nova e cola o brief. O resultado é o mesmo.

Versionamento: o mesmo de [`lote-v1.md`](lote-v1.md). Em `@1` os campos só crescem, e quem lê
ignora campo que não conhece. O formato é validado por `validarDivisao` em
`scripts/metricas.mjs` e travado por `tests/divisao.test.mjs`.

## Arquivo

- `${CLAUDE_CONFIG_DIR:-~/.claude}/orquestrador/divisoes/<session_id da principal>-<assunto>.json`,
  o mesmo nas duas edições.
- Escrito só pelo `metricas.mjs dividir`, nunca pelo modelo. O script lê o brief que a principal
  escreveu (até 16.000 caracteres), valida tudo e grava de forma atômica. Gravar de novo com o
  mesmo `assunto` substitui o arquivo.
- Ninguém apaga o arquivo sozinho. Quem o consome (o host, depois de abrir a sessão) pode apagá-lo
  ou guardar que já o usou. O `at` diz quando foi gravado.
- O arquivo **não autoriza nada**. A sessão nova é uma principal comum: ela faz a própria
  triagem, e merge, deploy e decisões seguem com o dono.

| Campo | Tipo | O que é |
|---|---|---|
| `schema` | `"orquestrador/divisao@1"` | |
| `de` | string | id da sessão principal de origem (`CLAUDE_CODE_SESSION_ID`/`CODEX_THREAD_ID`) |
| `at` | inteiro | gravação, ms desde a época |
| `lang` | `"pt"` \| `"en"` | edição do plugin; decide o comando de `prompt` |
| `assunto` | string | slug `[a-z0-9-]`, até 40, começa por letra ou dígito |
| `titulo` | string | 1–80 caracteres; título sugerido para a sessão nova |
| `estadoOrigem` | string | caminho do estado do lote de origem (`""` se não informado) |
| `brief` | string | caminho real (symlink resolvido) do brief `.md`; o script recusa brief fora da pasta do estado do lote de origem |
| `repos` | string[] | `owner/repo` em minúsculas (até 20); padrão: os `--repos` da origem |
| `frentes` | string[] | 1–20 nomes de frente (até 60) que passam para a principal nova |
| `prompt` | string | primeira mensagem da sessão nova: `/orquestrador` (`/orchestrator` em `en`), uma linha em branco e o brief |

Exemplo: [`divisao-v1.example.json`](divisao-v1.example.json).

## Como um host usa

1. Ler a pasta `divisoes/`. Considerar só arquivos válidos (`validarDivisao`, ou as mesmas regras
   no host) cujo `de` é uma principal do mesmo dono.
2. Oferecer o botão na página da principal `de`. O dono clica, e o host cria uma sessão **raiz**
   (sem pai) no mesmo projeto e na mesma máquina, com `titulo` e `prompt`. Sessão aberta pela
   própria principal vira filha dela, e o host recusa que filha de principal abra sessões: por
   isso quem abre a divisão é o dono ou o host, nunca a principal.
3. Depois de abrir, apagar o arquivo ou marcá-lo como usado.

As frentes listadas em `frentes` já saíram do `lote@1` de origem quando estavam na fila. Frente
com sessão viva nunca muda de principal (o `dividir` recusa).
