## Design system

- Build UI from the [draekien/design-system](https://github.com/draekien/design-system) shadcn registry. Load the `using-design-system` skill before any UI work.
- Install items into `packages/ui`, from the workspace root. Use these commands in place of the skill's `pnpm dlx` ones.
- Before the first component, run both once, in order:
  - `pnpm --filter @workspace/ui exec shadcn add draekien/design-system/tokens --yes`
  - `pnpm --filter @workspace/ui exec shadcn add draekien/design-system/button --yes --overwrite`
- The second replaces `packages/ui/src/components/button.tsx`, which has different variants and sizes; update every caller.
- Each other component: `pnpm --filter @workspace/ui exec shadcn add draekien/design-system/<item> --yes`.
- After adding items, run `pnpm exec biome check --write packages/ui`; registry imports fail `pnpm check` until then.
