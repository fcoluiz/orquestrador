# Changelog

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
