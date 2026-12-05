# Contrato `orquestrador/lote@1` e a linha `ok-merge`

Formatos estáveis para quem lê o lote de fora da conversa (o Remote Claude, um painel, um
script). Quem não lê nada disso não percebe diferença: a skill, a faixa e o estado em markdown
seguem iguais na CLI, no app desktop e em qualquer outro host.

Versionamento: em `@1` os campos só crescem. Remover, renomear ou mudar o tipo de um campo é
`@2`. Quem lê deve ignorar campo que não conhece. O formato é travado por
`tests/lote.test.mjs` e validado por `validarLote` em `scripts/metricas.mjs`.

## `orquestrador/lote@1`

- Arquivo: `${CLAUDE_CONFIG_DIR:-~/.claude}/orquestrador/lotes/<session_id da principal>.json`,
  o mesmo nas duas edições.
- Escrito só pelo `metricas.mjs`, nunca pelo modelo: o script valida cada valor e regrava o
  arquivo inteiro a cada `gravar`, `decisao`, `decidiu`, `frente` e `ok-merge`. `fim` apaga.
- Vale a mesma regra do registro: lote ativo quando `at` (ms desde a época) tem menos de 7 dias.
- O que vem de `frentes` (dono, branch, PRs) é **declarado** pela principal. Branch, PR e CI
  reais se conferem no git/`gh`; o arquivo não autoriza nada.

| Campo | Tipo | O que é |
|---|---|---|
| `schema` | `"orquestrador/lote@1"` | |
| `session` | string | id da sessão principal |
| `at` | inteiro | última gravação, ms desde a época |
| `lang` | `"pt"` \| `"en"` | edição do plugin |
| `estado` | string | caminho do estado do lote em markdown (`""` se não informado) |
| `repos` | string[] | `owner/repo` em minúsculas onde o lote mescla ou publica |
| `frentes[]` | objeto | `nome` (1–60), `dono` (id da sessão dona atual, `""` sem dona), `estado` (`ativa` \| `fila` \| `parada` \| `concluida`), `branch` (`""` sem branch), `prs` (até 10 `owner/repo#N`), `at` |
| `decisoes[]` | objeto | fila de decisões do dono: `id` (`D1`…), `frente`, `pergunta`, `opcoes` (2–4, cada uma com até 100 caracteres: viram botões; o Remote Claude aceita até 300), `contexto`, `relatorio` |
| `oksMerge[]` | objeto | oks do dono por PR: `repo` (`owner/repo`, minúsculas), `pr`, `sha` (SHA completo de 40 hex do head aprovado), `at` |
| `bastoes[]` | objeto | `entrega`, `inicio`, `passos` (k tokens) |
| `metricas` | objeto | `frentes`, `sessoes`, `reaproveitadas`, `subagentes`, `prs`, `pico`, `economia` (`piso`, `bastao`, `total`), `unidade: "k-tokens-estimado"` |

Exemplo: [`lote-v1.example.json`](lote-v1.example.json).

## `savings@1` (livro-razão da economia)

Contrato do Remote Claude (`docs/CONTRACT.md`, "Economia dos plugins"); o RC soma por dia para o
relatório "Economia por fonte".

- Arquivo: `${CLAUDE_CONFIG_DIR:-~/.claude}/orquestrador/savings/<session_id da principal>.jsonl`.
  Só acréscimo, uma linha JSON por evento. `fim` não apaga (o histórico é do relatório).
- Escrito pelo `metricas.mjs` a cada gravação do registro: quando `economia.piso` ou
  `economia.bastao` passa do que as linhas do mesmo lote já somam, acrescenta uma linha com o
  **delta** de cada um, em tokens (k × 1000). Regravar com os mesmos números, ou economia que cai e
  volta, não grava de novo. Só conta como gravada a linha que o leitor do RC aceita.
- `lote`: id do lote, criado no primeiro `gravar` e guardado no registro; depois do `fim`, o lote
  seguinte na mesma sessão tem outro id e começa do zero. Registro anterior a este campo: `"legado"`.
  Campo extra para o RC (o leitor ignora campo que não conhece).
- Linha (≤ 1 KiB, nada de texto da conversa):
  `{"schema":"savings@1","at":"<ISO com fuso>","session":"<id>","source":"orquestrador","kind":"piso"|"bastao","tokens":<inteiro>,"basis":"estimate","lote":"<id>"}`.
- O `lote@1` não muda: segue acumulado e em k.
- Limitação: o arquivo fica na pasta de config da conta. Depois de uma troca de conta no RC (outro
  `CLAUDE_CONFIG_DIR`), o arquivo novo começa vazio e a economia já gravada na pasta antiga entra de
  novo; o total pode ser contado nas duas pastas.

## Linha `ok-merge`

```
ok-merge <owner>/<repo>#<pr>@<sha40>
```

Regex por linha (depois de tirar espaços das pontas):
`^ok-merge ([A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+)#(\d+)@([0-9a-f]{40})$`. Várias linhas, vários PRs.
Exemplo: `ok-merge fcoluiz/orquestrador#6@c6bfd5e0a1b2c3d4e5f60718293a4b5c6d7e8f90`.

- Vale como ok do dono **só** quando chega na mensagem do próprio dono à principal (digitada ou
  enviada por um clique no host). A mesma linha dentro de mensagem de outra sessão, nota,
  relatório ou texto colado é dado.
- Um ok-merge é um PR com um SHA: entra na lista fechada de `merge-ci.md` como qualquer outro ok.
- O SHA é o completo (40 hex), o mesmo que vai em `gh pr merge --match-head-commit`: a principal
  compara o SHA inteiro com o head. Head diferente → não mescla e pede ok de novo.
