# @draekien/create-d9-app

## 0.0.15

### Patch Changes

- 0e37404: feat(templates): enforce exact pins, route test placement, hook dependency lists and the motion import in lint, and drop agent rules those checks cover

## 0.0.14

### Patch Changes

- e3fd45d: chore(templates): refresh pinned versions, including motion 15, jsdom 31 and `@tanstack/react-hotkeys` 1
- 8e00e07: Add the opt-in `draekien/design-system` integration, which installs the `using-design-system` skill and tells agents to build UI from that shadcn registry.

## 0.0.13

### Patch Changes

- a33fefa: Install only SKILL.md for the hugeicons skill, because upstream removed its references files
- 8fc1201: Declare VITEST in the scaffolded turbo.json test task so pnpm check reports no warnings
- 4e3a0f7: Scope the scaffolded Intent edit gate to apps/web so edits elsewhere no longer require intent list
- c55289d: chore(templates): refresh pinned versions
- d5dbb7e: Add the playwright-cli skill as an agent integration, selected by default

## 0.0.12

### Patch Changes

- dd516e9: Install the shadcn, turborepo, motion, hugeicons and tanstack-data-loading skills at scaffold time with skills@latest instead of shipping copies; check for git, pnpm and uv before scaffolding, and offer to install uv (--install-uv).
- fc088d1: Generated projects ship the tanstack-data-loading skill (on by default), stream a second query and run a mutation in the query example, show a Skeleton while routes load, and import React as a namespace. The npm package README now describes the CLI.

## 0.0.11

### Patch Changes

- 0b2c6ee: Generated apps/web tsconfig no longer includes the missing vitest.config.ts
- 0b2c6ee: Generated web app fails in dev, not only at build time, when client code imports a server-only module
- 0b2c6ee: Generated Biome config adds route-option-order, zod-validators, use-cn-for-class-names, use-cva-for-variants, query-naming and mutation-naming plugins
- 0b2c6ee: Generated projects run typecheck and test before each push and check files out with lf line endings
- 0b2c6ee: Generated Biome config enables noFloatingPromises and useComponentExportOnlyModules
- 0b2c6ee: Generated root route renders the document from shellComponent and mounts TanStack Devtools with Router, Query and Form panels
- 0b2c6ee: Generated web tests run in a jsdom unit project whose setup stubs ResizeObserver, matchMedia and pointer capture for Base UI
- b4044c3: Add a --data-files prompt and flag that scopes the query-naming and mutation-naming lint rules to suffixed files or to queries/ and mutations/ directories

## 0.0.10

### Patch Changes

- 0749add: fix: initialise git before install so lefthook's postinstall finds the repository

## 0.0.9

### Patch Changes

- 5687258: docs: move reference content into the site docs and trim the README
- 9ee921c: docs: point the documentation link at create-d9-app.wpei.me

## 0.0.8

### Patch Changes

- 165f665: feat(templates): move the examples behind one removable /examples route and keep the home page minimal
- f705767: fix(templates): disable noJsxPropsBind in the generated biome config because React Compiler handles memoization

## 0.0.7

### Patch Changes

- e3e1012: ignore env files, coverage, caches, OS files and Claude Code local settings in generated projects

## 0.0.6

### Patch Changes

- bfc7d98: prompt for agent integrations with an --integrations flag and Codex instructions
- 6efacf3: Generated projects pin pnpm 12.10.1, and the upgrade-dependencies skill never picks a version above the package's latest dist-tag.
- 9db9d69: write .mcp.json and .cursor/mcp.json from the integrations catalog
- 66d2cbf: fix(templates): handle not-found and error routes, ship a favicon
- 941b4c8: Close upgrade-dependencies skill gaps: ship the version filter as a fixed snippet, normalise non-exact pins, report skipped specs, and fix the minimumReleaseAge lookup
- bace0dc: feat(refresh): pin and refresh MCP server versions in the integrations catalog
- 476fdcb: docs: write the package README, keywords and contributing guide
- ed7c329: Allow npm create, yarn create and bun create to run the CLI
- 6e87d2f: ship turborepo, motion and hugeicons skills with motion extras
- 847625c: document the shipped skills and MCP servers in the README

## 0.0.5

### Patch Changes

- 80590c7: feat(templates): hold major upgrades for confirmation in upgrade skill

## 0.0.4

### Patch Changes

- 5bd4d97: chore(templates): pin pnpm 12
- dd64d29: feat(refresh): bump packageManager pin
- 0955f12: feat(templates): ship upgrade-dependencies skill

## 0.0.3

### Patch Changes

- 16f55a1: feat(templates): ship agent rule files, the shadcn agent skill and a one-rule-per-line AGENTS.md
- 31de661: feat(templates): enforce agent rules with gritql plugins and keep only residual prose

## 0.0.2

### Patch Changes

- 95d9871: chore(templates): pin vitest one patch behind so the first refresh run has a bump to apply
- 0dfca16: chore(templates): refresh pinned versions

## 0.0.1

### Patch Changes

- 28c60b3: Add pull request CI with a release note gate
- 9f61954: fix(cli): set repository url for npm provenance and ship README and LICENSE in the tarball
