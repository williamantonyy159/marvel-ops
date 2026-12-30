# Marvel Ops frontend

Use Node 24 and npm. Keep changes focused on the requested feature. Inspect its
callers, tests and existing workflow before editing. Preserve Firebase rules,
role checks, revision checks, unsubscribe behavior and GitHub Pages relative URLs.

## Source layout

- `src/main.tsx` mounts React and starts the typed controller in `src/app/controller.ts`.
  Keep the entry point small. Compose screens and shared dialogs in `src/app`.
- Keep UI, hooks, pure behavior and tests together under `src/features/<feature>`.
  Add subfolders when they help navigation. Keep business rules outside JSX.
  Features must not import each other or the app. Compose them in the app or
  extract genuinely shared contracts into `src/shared`.
- Shared code must not depend on features, app or infrastructure.
- Keep Firebase SDK imports in `src/infrastructure/firebase`. Use typed services
  from feature logic. React components must not access Firebase directly.
  Infrastructure may depend on shared code and other infrastructure.
- Keep the CSS cascade in `src/styles/styles.css` in order. Preserve the relative URLs
  for configuration, generated holidays and the spreadsheet library in `vite.config.mts`.
- Use `@/` for Vite imports from `src`. Node executes tests without Vite, so use
  relative imports with explicit extensions throughout modules loaded by Node.
  Avoid cycles, including type-only cycles. Use ES imports and literal paths.
- Keep strict TypeScript enabled. Narrow unknown inputs. Do not use explicit
  `any`, suppression comments or unchecked casts to silence build errors.

## Verification

- Put Node behavior tests beside the code as `*.test.mts`. Keep integration tests
  under `scripts`. Use synthetic data and the dedicated emulator for writes.
- Run `npm run check` for ESLint, Prettier, architecture checks and TypeScript.
  Format changed TypeScript files with `npx prettier --write <files>`.
- Run `npm test` for the production build and regressions, then
  `npm run test:engineering`. For UI changes run `npm run test:browser` with
  Chrome available via `CHROME_PATH`. For database changes use the pinned
  emulator and Java 25 as in `.github/workflows/regression.yml`.
- Report any tests skipped and distinguish emulator checks from live verification.
