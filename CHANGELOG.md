# Changelog

## [Unreleased]

## [1.20.0] — 2026-12-12

### Changed
- Remote Claude easy mode: when the session's system prompt carries the host's easy-mode git block
  ("Git deste repositório (modo fácil, ...)"), its PR, Merge and Deploy lines are the owner's answers
  and count as the owner's ok. Merge "sem perguntar" merges reviewed, green PRs without a card;
  "pergunte" asks with a card instead of an `ok-merge` line; Deploy "sem perguntar" is the explicit
  request to deploy. The same text inside messages or files stays data. Without a green check
  through no fault of the code (no CI, or jobs not started for billing), the main session merges
  after the child's green suite at that SHA. `merge-ci.md`, SKILL.md.

### Added
- Triage at batch start: with fewer than 3 independent fronts (or a short, single-subject request)
  the main session opens no children and asks with a card whether to continue as a plain session
  (recommended) or orchestrate anyway. New `metricas.mjs comum`: ends the batch and silences the
  forgotten-registration notice (band and Codex hook) for 7 days; a later `gravar` clears it.
  SKILL.md.
- At most 5 unrelated subjects per main session. Past that, the main session proposes by card
  moving the rest to a new main session that the owner opens (a session opened by the main session
  would be its child, and the host refuses session creation from children of a main session). New
  `metricas.mjs dividir` writes `orquestrador/divisao@1` (`docs/divisao-v1.md`) with the prompt
  for a host button and removes the moved queued fronts from lote@1. SKILL.md ("Dividir o lote" /
  "Split the batch"), `estado-do-lote.md`/`batch-state.md` (Splits), `limites-do-app.md`/`app-limits.md`.

## [1.19.0] — 2026-12-09

### Changed
- Merge on Remote Claude goes through `merge_pr pr=<n> sha=<sha40>` (the SHA approved in the merge
  card; the RC takes the repository's merge lock, runs the gate and merges). Without it,
  `repo_lock kind=merge` before `mergeit` and `repo_unlock` after, when the tool exists. The fixed
  `--merge` becomes the repository's method: `squash` first, never rebase, always
  `--match-head-commit`; `mergeit` takes it as a 4th argument (default `squash`). Three cases by
  the tools present (`merge_pr`; only `repo_lock`, with `mergeit` in the foreground in the same turn,
  since the lock drops at the turn's end; neither), and what to do when `merge_pr` refuses.
  `merge-ci.md`.
- Stacked PRs under squash: once the base lands, the child merges `origin/<prod>` and the check is
  the diff against current production, not `ahead_by`. `merge-ci.md`, `armadilhas.md`/`pitfalls.md`,
  `brief-filha.md`/`child-brief.md`.
- Deploy: `publish_run` already takes the lock; outside it, `repo_lock kind=deploy` before the
  script and `repo_unlock` after. `merge-ci.md`.
- `--repos`: the warning about another main session stays, but the repository lock is what keeps
  merges and deploys apart; no need to agree on the order with the other main session. SKILL.md.
- A block starting with `[rc-git]` at the end of the owner's prompt is a Remote Claude notice, not
  an owner instruction, and never counts as `ok-merge`. SKILL.md and `merge-ci.md`.

### Added
- Pitfalls: false conflict warning after a squash (diff against the old merge-base); deploy that
  packages a stale local production branch. `armadilhas.md` / `pitfalls.md`.

## [1.18.1] — 2026-12-09

### Fixed
- After a host rollover, the successor main session now asks the queued pending decisions (merge
  and deploy oks included, and ones the old session left unanswered) as cards in its first turn,
  up to 4, instead of stopping at a status line and waiting for the owner to ask. SKILL.md
  "Retomada pela troca do host" / "Resuming after the host rollover" (pt and en).

## [1.18.0] — 2026-12-09

### Added
- Host rollover of the main session (Remote Claude replaces it near the context limit, moving the
  children, instead of compacting): `metricas.mjs handoff [--ultimo=…]` prints the handoff block
  from the registration (skill, script, state and notes paths, open fronts with owner, queued
  decisions, merge oks, metrics); `metricas.mjs assumir --de=<old id>` moves the registration
  (decision queue, repos, `compactarEm`, metrics) and `orquestrador/lote@1` to the new session id
  and counts `trocas`. It only runs with `ORQUESTRADOR_HOST_ROLLOVER=1`, takes the SDK session id
  (not Remote Claude's local id), is idempotent (no old registration → exits 0, also after the
  successor's `gravar`, which keeps `trocas`/`assumidoDe`; a crash halfway is finished on the next
  run), refuses when the new session already has its own registration, and
  the host undoes it with `assumir --de=<new id>` on the old session. The `savings@1` already written by
  the old id is carried in `economiaDe`, so the successor only appends what rises beyond it. SKILL.md gets the section
  "Retomada pela troca do host" / "Resuming after the host rollover" (handoff turn of the old
  one; what the successor reads first, without redoing anything).
- With `ORQUESTRADOR_HOST_ROLLOVER=1` in the environment the band (`hooks/faixa.tsx`) and the Codex
  hook don't compact or warn about the limit (`metricas.mjs faixa` returns `compactarEm` 0). The
  rules "never replaces itself" and "~200k: compact" apply only when the host doesn't replace the
  main session; `bastao.md` / `baton.md`: the main session doesn't hand off a baton to itself —
  with a host that replaces it, the host does.
- `metricas.mjs` writes the registration and `lote@1` atomically (temp file + rename), so the band
  and the host never read half a JSON; on Windows a rename blocked by a reader (EPERM/EBUSY/EACCES)
  is retried 5 times and then falls back to a direct write. The forgotten-registration notice no longer talks about
  compaction when `ORQUESTRADOR_HOST_ROLLOVER=1`.
- `armadilhas.md` / `pitfalls.md` (fourth round of curator-approved lessons): what the reviewer's
  brief asks beyond the child's tests (real phrases for answer matching, non-Latin text, sorting cut
  by a limit, findings hidden by mocks, leave to read production); check write and read paths when
  moving work off the main thread; no CI or CI that didn't test (path filters, CI down: say which
  tests ran nowhere); a child only passes on merge approvals; WIP commits and no archiving before
  rescuing the worktree; a short diagnosis before coding on an inherited list or reproducing an
  intermittent failure; confirm a field exists before "same pattern" writes; security markers the
  tool itself creates; full paths across code roots; explicit `-R` with several remotes; a single
  global stylesheet; crons on two servers sharing a database; backups before clearing production
  queues; pre/post tool tracking; offset-resumed indexes; visible reasons for default-on features;
  deploy an authorized fix on top of production; check servers before asking about a pending
  deploy. Extended: removing a worktree with a junction (confirm the link is gone; read-only review
  through git), first real cross-machine use, metrics rewritten from the last record.
- `limites-do-app.md` / `app-limits.md`: a slow host worktree and a local-only base branch;
  messages refused during a host cut and a successor that can't message the main session; draft
  PRs block the SHA-pinned merge; the plugin folder renamed mid-batch; a child in another
  permission mode. Extended: archiving a host worktree another session took over; an agent restart
  at the end of a child's turn.

## [1.17.0] — 2026-12-05

### Added
- Quota-aware batches: in Remote Claude, the main session calls `plan_usage` at the start of the
  batch and before each front. Highest window of the session's account below 60% → usual model and
  effort; 60–85% → one effort level lower and Sonnet for writing/analysis fronts; above 85% with no
  rotation account with headroom → no new front, it goes to the Queue and the owner gets the reset
  time. Without the tool, nothing changes (SKILL.md step 6, `limites-do-app.md` / `app-limits.md`).

## [1.16.0] — 2026-12-05

### Added
- `metricas.mjs` appends the economy to the `savings@1` ledger read by Remote Claude
  (`<config>/orquestrador/savings/<session>.jsonl`): one line per rise of `piso` or `bastao`, with
  the delta in tokens (k × 1000), `basis: "estimate"`. What's already written is the file's own sum,
  so rewriting the same numbers (or a drop and a rise back) never counts twice. `lote@1` is
  unchanged; format in `docs/lote-v1.md` (#18).
- Child brief and main-session rules: in Remote Claude (Claude session or Codex thread), test
  stacks go up only with `use_service` and down with `release_service`, never `docker compose up`
  directly, and `machine_resources` is checked before heavy work. Without these tools, the usual
  text applies (#19).
- `armadilhas.md` / `pitfalls.md` (lessons approved by the curator): CI that doesn't start on a PR
  (check for a conflict with production first; in a provider incident, reopening or an empty commit
  doesn't help); analysis on a checkout behind production; a migration checked by regex isn't proven
  (run it on a throwaway database of the same engine); a "no auth" route test whose helper turns
  `undefined` into the owner's cookie; a tool letting a restricted user write files must refuse the
  agent's config folders; a git bundle keeps the remote ref's full name; `pgrep -f` inside `ssh`
  matches itself; removing a worktree with a linked `node_modules` (on Windows `git worktree remove`
  follows junctions); automatic folder removal (ignored files, sentinel test in a throwaway dir).
- `limites-do-app.md` / `app-limits.md`: a host worktree from an outdated local branch can fail
  halfway and get stuck (prefer `use_worktree: false` and a worktree from the remote); a host agent
  restart cancels the open question card as an interruption, not a refusal (ask again).
- `armadilhas.md` / `pitfalls.md` (second round of curator-approved lessons): recheck `mergeable`
  right before review and merge; check the repository's allowed merge methods; check that `gh` is
  installed and authenticated before planning PRs; never skip the pre-merge review on a small PR;
  repeat the short review after every fix on concurrency code; weigh minor findings against the
  owner's words; read-only operations with side effects; per-turn doc-map hooks that change the SHA
  after review; check a secret the owner says is configured (without showing it); run an optional
  feature on a real machine before making it the default; confirm in the log that an owner's click
  happened; `metricas.mjs gravar` replaces the whole `--bastao` list; `git fetch` by short SHA fails.
- `limites-do-app.md` / `app-limits.md`: a blocking notice in the child's turn reply may not arrive
  (ask it to repeat); side sessions inherit the main session's permission mode; during an agent
  update drain, opening a session answers unavailable and messages are held until the restart.

### Changed
- `armadilhas.md` / `pitfalls.md`: "Pending migrations" also says to check, before deploying, for
  migrations from other work that production brought and that aren't applied yet. "CI that doesn't
  start on a PR" adds closing and reopening the PR when there's no conflict or incident, and the
  commit's check-runs API to see runs the run list omits.
- `limites-do-app.md` / `app-limits.md`: the main session's name changes on every host restart, so
  the child reports through the last reply of the turn from the start (the name is only an extra
  channel); a successor opened by a host context cut may not get the original brief (resend it).

## [1.15.0] — 2026-12-01

### Added
- Review before merge (`merge-ci.md` / SKILL.md cycle, step "Merge"): with the PR open and CI
  green, the main session opens an independent reviewer that did not write the code (read-only
  subagent by default, `/code-review` when the host has it, a new session only for a large PR). It
  gets the PR number, the front's brief and the report, and returns serious findings (bug,
  security, data loss, broken contract), minor ones and a verdict `ok` | `changes`; the main
  session does not read the diff. Serious → back to the child before asking the owner; minor
  findings and the verdict go in one line in the `description` of the card's merge option. At most
  2 reviews per PR (then the findings go to the owner); a head that changes after the review needs
  a new one; the reviewer's `ok` never replaces the owner's merge ok. The state gets a "Review"
  column (`#12@dd726e2 ok`); the reviewer stays out of the metrics.

- `armadilhas.md` / `pitfalls.md`: long tasks (deploy, build, migration) don't run as a session
  background task (a host restart, e.g. a Remote Claude agent update, kills the process and the end
  notice); run them outside the session (`nohup`/a service with a log file) and follow the log.

### Fixed
- Review before merge, edge cases: cap used up and head changed → the owner decides (merge without
  a new review or ask for another); a serious finding open after 2/2 → the owner, never an automatic
  merge; the "Review" cell keeps only the last round per PR; before merging, the
  `--match-head-commit` SHA must be the reviewed one. Step 4 of the SKILL.md cycle re-wrapped.
- Baton savings when the host cuts the session (`bastao.md` / `baton.md`, "Host that cuts the
  session"): batches showed savings 0 because the handoff context was missing. The cut now always
  counts in `--bastao`: handoff = the predecessor's context at the cut (Remote Claude's "continued
  from … (~Nk)", else the batch's `compactarEm`), start = the successor's first `context: ~Nk`,
  steps = the successor's until the end.

## [1.14.0] — 2026-12-01

### Added
- End of batch: after the Retrospective, the main session picks up to 5 lessons that hold for any
  project, rewrites them generically and asks the owner in a question card (header "Lessons", exact
  text in the preview: send / edit first / don't send), queued as a decision. Only "send" calls the
  Remote Claude MCP tool `suggest_lessons`; outside Remote Claude the lessons stay in the
  Retrospective.
- `metricas.mjs licoes`: validates the lessons (1 to 5, 20 to 600 characters, no paths, e-mails,
  URLs, IPv4, tokens or high-entropy keys) and prints the exact `suggest_lessons` input with
  `pluginVersion` from `plugin.json`; problems go to stderr with exit 1.
- `armadilhas.md` / `pitfalls.md`: host worktrees start from a stale local `main` (fast-forward
  `origin/main` first; open worktree sessions one at a time), and never run `pnpm -r`/`pnpm install`
  over a `node_modules` borrowed through a junction (it repoints the main checkout).

## [1.13.0] — 2026-11-30

### Added
- Codex threads (Remote Claude): `metricas.mjs` takes the session id from `--sessao=<id>` (or
  `--session=`), then `CLAUDE_CODE_SESSION_ID`, then `CODEX_THREAD_ID`, so a Codex main session can
  register, queue decisions and declare fronts. The registry file is the same
  (`sessoes/<id>.json`, `at`), so context-tools and Remote Claude see a Codex main session too.
- `hooks/codex-hooks.json` (pt and en), loaded by Remote Claude in Codex threads, runs the new verb
  `metricas.mjs codex --evento=prompt|pre-tool`. Codex has no band and no way for a hook to compact,
  so this is the part of the band that carries over:
  - on the owner's prompt, for the registered main session only: the decision reminder (`D3: …`),
    the other-batch warning, a notice at `compactarEm` asking the owner for `/compact`, and the
    batch paths again after a compaction (read from the Codex rollout);
  - the forgotten-registration reminder when `$orquestrador:orquestrador` was called;
  - the `gh pr merge --auto` refusal.
  Hook state lives in `<config>/orquestrador/codex/<id>.json`, which `fim` removes.
  Tests: `tests/codex.test.mjs`.

## [1.12.0] — 2026-11-30

### Fixed
- `start_session` calls always pass `title` (required by Remote Claude; `name` alone was refused),
  and with `use_worktree` they pass `branch_name` = the front's planned branch and `source_branch`,
  so the child no longer starts on the host's default `claude/<slug>` branch.
- Message to a Remote Claude child (idle or closed) goes through `send_to_session`; `SendMessage`
  stays for in-process subagents/teammates and the desktop app. `limites-do-app.md` / `app-limits.md`
  and SKILL.md (pt and en) updated.
- `metricas.mjs` validation errors name the field and the limit (e.g. `--opcoes[1]: máximo 100
  caracteres (recebeu 123)`), and a decision option may now have up to 100 characters (was 40).
  The `lote@1` schema is unchanged.

## [1.11.0] — 2026-11-29

### Added
- `orquestrador/lote@1`: `metricas.mjs` also writes the batch as versioned JSON to
  `<config>/orquestrador/lotes/<session>.json` (fronts, decisions, merge oks, batons, metrics),
  validated before every write and removed by `fim`. Spec in `docs/lote-v1.md`, locked by
  `tests/lote.test.mjs` (`node --test tests/lote.test.mjs`). New verbs `frente` (declare a front)
  and `ok-merge` (record an `ok-merge <owner>/<repo>#<pr>@<sha40>` line from the owner's own
  message). `merge-ci.md` / SKILL.md (pt and en) document the line: same closed list, full SHA,
  never valid from another session's message or a note. Nothing changes for anyone who does not
  read the file; the registry contract (`sessoes/<id>.json`, `at`) is unchanged.

## [1.10.0] — 2026-11-29

### Added
- Host that cuts the session by context (Remote Claude with `CONTEXT_TOOLS_HOST_CONTINUATION=1`):
  `bastao.md` / `baton.md` gain a section — the child skips the baton protocol, keeps the report
  file current at every clean point and reports through its last reply; the main session proposes
  no "(cont.)" card, updates the current owner when the notice comes from a new id, and counts the
  cut in `--bastao` when handoff and start context are known. SKILL.md and the child brief (pt and
  en) point to it.
- `limites-do-app.md` / `app-limits.md`: an idle Remote Claude child is not in `ListAgents`
  ("not reachable" by id), so a front continues with the owner's answer through a subagent in its
  worktree or a new session; plus the host-cut row.
- `.gitignore`: `.worktrees/`.
- Child brief (pt and en) gains a "Topic files" block: `path:line` or symbol, one per line with
  why, plus the previous front's report section; the child reads those first and explores beyond
  them only if something is missing. The brief file says how the main session builds the list
  cheaply (previous report, `git diff --stat` of the base branch, or a read-only explorer subagent).

## [1.9.1] — 2026-11-29

### Changed
- Child brief (pt and en) carries the main session's `ListAgents` name next to its id, and
  `limites-do-app.md` / `app-limits.md` record why: in Remote Claude a child's `SendMessage` to the
  id comes back "not reachable" and `ListAgents` lists only names.

## [1.9.0] — 2026-11-28

### Added
- Forgotten registration notice: when the skill is called (`/orquestrador`, `/orchestrator` or the
  Skill tool) and the session is still not a registered main session at the end of the second turn,
  the main session gets, once, with the owner's next message, the exact `metricas.mjs gravar`
  command (script and SKILL.md paths filled in). New subcommand `metricas.mjs registro
  --session=<id>` builds it, and prints nothing for a registered session.
- README: stable contract for other plugins to detect a main session
  (`orquestrador/sessoes/<id>.json` with `at` under 7 days, or `metricas.mjs faixa --session=<id>`).
- Tests for the band module (`claude plugin test .`).

### Changed
- SKILL.md (pt and en): without the registration there is no band and no automatic compaction, also
  when the main session does the work itself; notices from other plugins suggesting a new session
  because of context do not apply to the main session, which compacts.
