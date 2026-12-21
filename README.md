# Marvel ops: export from Claude (21 Dec 2026)

| Path | What |
|---|---|
| `index.html` | Latest app code (Marvel ops). `const MODE` switches between `'board'` (sprint board) and `'internal'` (unplanned log + Pulse) |
| `legacy/sprint-board-old.html` | Older standalone sprint-board page, for reference only |
| `data/tickets.json` | 32 sprint-board tickets (newest copy of each, merged from both Claude artifacts) |
| `data/unplanned.json` | 238 unplanned-work entries |
| `sheets-import/Marvel-Sprint-Board_tickets.csv` | Tickets, ready for Google Sheets (File → Import) |
| `sheets-import/Marvel-Internal_unplanned.csv` | Unplanned log, ready for Google Sheets |
| `PROMPT.md` | Prompt to paste into Antigravity to continue the migration |

The data is a snapshot taken at export time. Anything logged in the Claude artifacts after this point is not included, so freeze edits there, or re-export just before you switch over.

Open this folder as the Antigravity workspace, then paste the prompt from `PROMPT.md`.
