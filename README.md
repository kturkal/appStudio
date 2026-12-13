# appStudio

Design your app inside its own dev server. Your AI coding agent turns the edits into code.

appStudio is a Vite plugin. It adds a studio at `/__appstudio/` on your dev server with two pages:

- **Design** shows your running app in a phone frame. Click any element to select it, change its type, spacing, size and colors, or double-click text to rewrite it. Edits are previewed live and recorded as pending changes.
- **Comment** mode on the Design page lets you pin a note for your agent on any spot in the app, such as "add more drop shadow" on a button. Pins are numbered and stay attached to their element.
- **Screens** shows every route of your app side by side as live frames. Click one to design it.

Each change records the source file and line of the element it touched. A coding agent (Claude Code, Cursor, or anything that speaks MCP) reads the pending changes from the dev server, edits the real source, and marks them applied. Hot reload then replaces the preview with the real code.

Status: early. Svelte 5 only (SvelteKit, or plain Svelte on Vite), local dev server only.

## Try the demo

```sh
bun install
bun run dev
```

Open the appStudio URL printed in the terminal, make a few edits, then ask your agent to "apply my appStudio changes". `examples/demo/.mcp.json` already points Claude Code at the MCP server when you start it in that folder.

## Use it in your app

```ts
// vite.config.ts
import { sveltekit } from '@sveltejs/kit/vite';
import { appStudio } from 'appstudio';

export default {
	plugins: [appStudio(), sveltekit()]
};
```

Then connect your agent to `http://localhost:5173/__appstudio/mcp` (HTTP transport). For Claude Code:

```sh
claude mcp add --transport http appstudio http://localhost:5173/__appstudio/mcp
```

The plugin only runs under `vite dev`. It adds nothing to production builds.

### Plain Svelte on Vite (no SvelteKit)

There are no file routes to discover, so list your screens in `appstudio.json` (or add them from the Screens page), and tell the plugin which files are screens so that everything else is flagged as a shared component:

```ts
plugins: [appStudio({ screenFiles: ['src/routes', 'src/App.svelte'] }), svelte()];
```

## How it works

| Part | Where | What it does |
|---|---|---|
| Plugin | `src/node/plugin.ts` | Serves the studio, the API and the MCP endpoint, and adds the frame agent to your app's pages |
| Frame agent | `src/agent/agent.ts` | Runs inside your app when it is shown in the studio: selection, live previews, source lookup |
| Studio | `src/studio/` | The Design and Screens pages |
| Change log | `src/node/changes.ts` | Pending and resolved edits, saved in `.appstudio/changes.json` |
| Screens | `src/node/screens.ts` | Finds routes in `src/routes`; example paths for dynamic routes live in `appstudio.json` |
| MCP server | `src/node/mcp.ts` | `list_changes`, `resolve_changes`, `list_screens`, `add_screen` |

Source locations come from Svelte's own dev build, which records the file, line and column of every element. An element written in a shared component (anything other than a `+page` or `+layout` file) is flagged, because editing it changes every place the component is used.

Commit `appstudio.json` (your screen list). Ignore `.appstudio/` (local change log).

## Not built yet

- Drag to move and resize; inserting new elements
- Named states per screen (signed out, empty, loading, error)
- Design tokens in the inspector
- Screenshots attached to changes
- React and Vue
- Hosted dev servers and on-device preview

## License

Apache-2.0
