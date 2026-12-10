# App limits that shape the design

Observed in practice in the Claude desktop app (Code tab), in November 2026. Re-check if the app
changes.

| Limit | Consequence for the orchestrator |
|---|---|
| A session only receives end-of-turn notices from the sessions **it created**. | The main session never replaces itself. If a "(cont.)" of the main session existed, the notices would keep going to the old one. Children must reply by `SendMessage` straight to the main session's id. |
| `start_session` with `user_asked` is **refused** when the turn was started by another session or an automated event (task-notification, side-sessions-event). | In those turns, the main session can only propose a card (`own_initiative`). It starts the card with `proposal_id` on the owner's next message. |
| A child cannot create sessions that the main session controls. | A child never creates a session. It asks the main session. |
| In Remote Claude, a session the main session opens with `start_session` is always its child, and the host refuses session creation from a child of a main session. | A "sibling main session" opened by the main session could not have children. Splitting the batch goes through the owner (a new session with no parent) or a host button (SKILL.md, "Split the batch"). |
| `SendMessage` may answer "not delivered in 20 s" and still deliver later. | Check with `get_session` (`isRunning`, `lastActivityAt`). Don't resend. |
| A message to a busy session is **queued** and runs at the end of the current turn. | You can send the next task before the child finishes; it picks them up in order. Never queue for a child that is handing off its baton: send only to the current `owner:`. |
| A permission denied in a child (e.g.: SSH, `gh pr merge`) cannot be worked around by another session. | The main session **never** runs it on the child's behalf. Ways out: the owner approves in that session; or the allowlist is adjusted beforehand. Actions that already belong to the main session (merge, deploy) it does with its own permission when the **owner asks it**, not because the child was blocked. |
| A child may sit on a permission prompt without raising a notice. | Every round, the main session checks children with no activity (`get_session`: `isRunning`, `lastActivityAt`) and tells the owner which session awaits approval. |
| `archive_session` in auto mode may come back asking to repeat with the `session` field the hook generated. | Repeat once with exactly the quoted input. If denied again, tell the owner. |
| `archive_session` refuses a session with a live background task. | Try again later or leave it to the owner via the sidebar. |
| Archiving a session created with the app's worktree deletes the worktree. | Sessions with `use_worktree: false` (git worktree created by the child itself) lose nothing; even so, only archive with the PR merged or the work already delivered. If another session took over the archived session's host worktree, it loses the folder: only archive after the merge. |
| `start_session` with a host worktree from an outdated local branch can fail halfway and leave the worktree stuck. | With local `main` behind the remote, prefer `use_worktree: false`: the child creates its own worktree from the remote (`git fetch origin && git worktree add -b <branch> <folder> origin/<production>`). See the pitfall "Host worktree starts from local `main`". |
| `own_initiative` cards expire in 7 days. | Record the `task_id` in the batch state. |
| A restart of the host's agent cancels the open question card, and it comes back as an interruption, not as the owner's refusal. | Don't treat it as "no": ask the question again before acting. |
| Running out of credit, hitting the session limit ("session limit · resets …") and an app restart drop **all** children at once, with no notice to the main session. | Before opening several children, check credit and limit. Every round, `ListAgents`/`get_session` on all children; one that vanished is reopened as v2 from its worktree (git status/log), not from scratch. A restart of the app's agent at the end of a child's turn also stops it without resuming and without an immediate notice: when chasing a child that has been silent for long, check its branch, commit and report and, with no sign of life, reopen the front in a new session from the saved report. |
| In Remote Claude, quota headroom is only visible through the `plan_usage` tool (5 h and weekly windows of the session's account, the rotation accounts, the other provider). The numbers come rounded down, may be up to ~10 min old, and do not count other machines. | Model/effort rule by band (SKILL.md, step 6): wide bands, never an exact threshold. Above 85% with no account with headroom, the front goes to the Queue and the owner gets the reset time. |
| In Remote Claude, a child's `SendMessage` to the main session's **id** comes back "not reachable", and `ListAgents` shows only **names** (`<project>-NN [ref]`), no session id. Seen on 2026-11-28: the child finished and could not report. The main session's name **changes on every host restart**, and a child sending to the old name can't find it. | The child's reporting channel is the **last reply of the turn**: the end-of-turn notice always reaches the main session, and the brief says to use it from the start (summary also in the report). The main session's **name** as `ListAgents` shows it (the main session runs `ListAgents`, whose first line gives its own name) goes in the brief only as an extra channel, for a mid-turn message; after a host restart it may be stale. |
| A blocking notice written only in the child's turn reply may not reach the main session. | If the child says it is stopped by a block the main session did not receive, ask it to repeat the reason in its next reply. |
| In Remote Claude, an **idle** child does not show in `ListAgents`, and `SendMessage` by id gives "not reachable": `SendMessage` only reaches subagents and teammates in the same process. Seen on 2026-11-30 while passing on an owner's answer. | Main session → child in Remote Claude (`start_session`/`send_to_session` are among the MCP tools): **always `send_to_session`** (`session` = id or exact title, `prompt`). It reaches an idle or closed child (which is resumed) and is queued if the child is busy; the reply comes later as a `<side-sessions-event>`. It only works for sessions the main session started. `SendMessage` stays for subagents and teammates. If `send_to_session` fails: a subagent in the front's worktree, or a new session with the brief and the report. |
| Remote Claude may cut a child by context on its own (`CONTEXT_TOOLS_HOST_CONTINUATION=1` in the environment): it opens the successor at the end of a turn with the same parent, cwd, model, effort and mode, and archives the predecessor afterwards. The main session is not cut. The successor may not receive the original brief. | No "(cont.)" card for those children: `baton.md`, "Host that cuts the session". On the successor's first return, send it the front's rules (brief) again. |
| Side sessions opened by the main session inherit its permission mode; in a free mode no approval card shows up. | To test the pending-card flow in that mode, use a question card. |
| While the host's agent drains for an update, opening a session answers unavailable and messages to children are held until the restart. | Wait for the restart to open sessions; after it, run `ListAgents` again, because the main session's name changed. |
| Creating the worktree through the host (`use_worktree`) can take over 30 s on an overloaded machine, and the base-branch parameter only accepts a local branch (`origin/main` is refused). | Create the worktree by hand and open the session with `use_worktree: false`, pointing to the folder. With a host worktree, the child updates the base itself (pitfall "Host worktree starts from local `main`"). |
| A message sent to a child while the host cuts it by context is refused, and the successor can't send messages to the main session: its summary only arrives at the end of its turn. | Record the message as pending in the state and resend the brief and the task to the successor when its notice arrives. The brief always asks for the report as a file in the batch notes folder. |
| A PR opened by a child may come out as a draft, and the SHA-pinned merge fails until it is marked ready. | Before the merge, check `isDraft` and mark it ready (`gh pr ready`). |
| The plugin's folder may be renamed during a long batch: the `metricas.mjs` path recorded in the state stops existing, and front registration starts refusing for lack of a link to the main session. | Find the script again and redo the main session's registration (`metricas.mjs gravar`) with the new path. |
| A child opened in a different permission mode may have git write commands refused. | Open the replacement in the same mode as the other children instead of retrying. |

## Experimental (optional, unconfirmed): continuation without an owner message

Hypothesis: the app's rules open an exception to the refusal above — in a `<side-sessions-event>`
turn that comes right after the owner's own turn (or another such turn), the main session may start
a session for a step the **owner already asked** to run in its own session. The refusal seen in
practice may have been because the request didn't say so, or because the turn was started by a
child's `SendMessage` (which stays refused).

How to test without risk (the current path remains the fallback):
1. At the start of the batch, the main session asks the owner for an explicit sentence, in their
   words, such as "each front and each context continuation runs in its own session; you may start
   them". Record it in the state under "Owner's decisions".
2. When there is a pending baton and the turn is a `<side-sessions-event>`, try `start_session`
   with `initiation: "user_asked"` for the "(cont.)", with the usual brief.
3. Accepted → follow the baton protocol as usual (write `owner:` etc.). Refused → propose the card
   (`own_initiative`) as today. Turn started by a child's `SendMessage` → don't even try: card.
4. Record the result in the state's Retrospective and, once confirmed in two batches, move it to
   the table above and simplify the baton.
