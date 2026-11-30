<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

- Existing offer Edge Functions use the Lovable AI Gateway SDK through a pinned shared import map; preserve the handler contract and no-login access because the frontend already calls these endpoints.
- Generate AI model declarations with the SDK CLI and load their augmentation from src/ai-gateway.types.ts; do not hand-edit generated contracts.
- Read default frontend AI connection values through typed dot-property import.meta.env accesses in frontendEnv.ts; the production compiler does not replace bracket-property reads, so test its transformation to prevent demo fallback.
- Keep the Lovable-managed .env committed (only public VITE_ values); publish builds read repo files, and an ignored .env makes the live site fall back to the mock AI client.
- Bind AI summary numeric references to server-formatted engine facts, then validate the rendered summary; this prevents generated arithmetic from entering comparisons.
- Select the document model explicitly on every extraction and reconciliation call; keep shared defaults unchanged so reader upgrades do not alter summary generation.
- Accept a single exact extra tool-input envelope only after validating its contents against the requested schema; gateway responses can wrap otherwise valid extraction arguments.
