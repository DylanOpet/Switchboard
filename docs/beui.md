# Switchboard’s beUI components

The desktop app bundles source from the [free beUI registry](https://beui.dev/r) with its [MIT license](../scripts/licenses/beui-MIT.txt). It uses the same local components in the simulator, the browser preview and the installed app. No beUI account, service connection or API key is needed to build or run Switchboard.

## Find the source

[The registry configuration](../components.json) maps `@beui` to `https://beui.dev/r/{name}.json`. The `@/` TypeScript alias points to `src/`. Components live under `src/components/agents` and `src/components/motion`, with shared helpers under `src/lib`. The [theme](../src/beui-theme.css) supplies default tokens. [Workspace styles](../src/style.css), [onboarding](../src/guide.css) and [summaries](../src/summary.css) set the desktop spacing, colors and layout.

| Where to start | Free registry items |
| --- | --- |
| [Shared fields and buttons](../src/Controls.tsx), [operator choices](../src/Common.tsx) | `button-base`, `button-stateful`, `input`, `select`, `switch`, `checkbox`, `radio`, `alert`, `collapsible`, `tooltip` |
| [Navigation](../src/App.tsx), [settings](../src/Settings.tsx), [guide](../src/Guide.tsx), [provider examples](../src/PortalTour.tsx) | `shared-layout-bg`, `animated-sidebar`, `card`, `checkbox`, `breadcrumb`, `pagination`, `expanding-arrow-button`, `status-icon`, `morphing-modal` |
| [Composer](../src/Composer.tsx), [monitor](../src/Monitor.tsx) | `popover`, `prompt-input`, `dynamic-island`, `digit-swap`, `expandable-action-bar`, `loader` |
| [Live and saved conversations](../src/Transcript.tsx) | `message`, `message-bubble`, `message-scroller`, `message-status`, `thinking-shimmer`, `streaming-response` |
| [Call summary](../src/CallSummary.tsx) and confirmations | `card`, `tabs`, `copy-button`, `approval-card`, `agent-progress` |
| [History](../src/History.tsx) | `table`, `morphing-search`, `animated-badge`, `loader` |

## Preserve these behaviors when updating

- The Rust session drives the timer, call controls and activity graph. Keep hang-up available independently of the expandable tools. Never infer phone state from an animation.
- A phone icon marks the idle console, and the Dot Matrix loader appears while a call connects or waits for its first speech. The two audio tracks draw timestamped samples from the app. Typing dots and shimmer stay outside the transcript so pauses never produce saved lines.
- The instruction editor sends on Enter and keeps Shift+Enter for a new line. The call objective and other multiline fields keep Enter for a new line. Confirmation buttons must respect disabled and pending states.
- The modal uses the system webview’s native dialog for focus, nested overlays and Escape. The beUI spring, view transitions and scroll lock sit inside that boundary. Check keyboard dismissal and focus return from embedded selectors and approval prompts.
- History sorts and searches metadata locally. The virtual table recalculates its row height at narrow widths. Search displays 40 matches per page. Only opening a call can request its stored transcript.
- Keep reduced motion, readable focus rings and usable controls without hover. Switchboard disables component sounds during calls.

## Update a component

For optional editor integration, follow [beUI’s agent guide](https://beui.dev/docs/ai-agents) and use the [free skill](https://github.com/starc007/ui-components/tree/main/skills/beui). In Codex, register the public MCP with `codex mcp add beui --url https://mcp.beui.dev/mcp`. The server and skill belong in the developer’s environment.

Look up the exact install slug with `search_components` or `list_components`. Check `get_component_docs` and `get_component`, or read the registry’s Markdown and inspect the source with the shadcn CLI. For example, [message bubble documentation](https://beui.dev/r/message-bubble.md) covers the markup used in the conversation.

```sh
npx shadcn@latest view @beui/message-bubble
```

Run the matching `add` command in a clean checkout for a new item. Compare existing files before replacing shared helpers. Review local edits, dependencies, focus behavior, portal targets and animation preferences. Keep the license and generated notices current with `npm run notices`.

Run the [full checks](development.md#run-the-checks) before packaging. The browser tests exercise both motion preferences, simulated call states, a 253-call archive and keyboard navigation without contacting providers. Use `node tests/summary.mjs --inspect` and `node tests/setup.mjs --inspect` for layout review with fictional examples.
