# Agent instructions

## Kokonut UI

This project uses [Kokonut UI](https://kokonutui.com), a shadcn/ui component registry (`@kokonutui` in `components.json`).

- Before building an animated or interactive component from scratch, check https://kokonutui.com/llms.txt for an existing one.
- Install components only with `npx shadcn@latest add @kokonutui/<name>` (writes `components/kokonutui/<name>.tsx` plus dependencies). Never paste component code by hand.
- Edit installed components in place rather than wrapping them.
- Any Kokonut docs page is available as Markdown by appending `.md` to its URL.
- Restyle installed components to the Rosette palette (white ground, rose accent, black text; see DESIGN.md) — don't ship the registry defaults as-is.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
