import { execFileSync, spawnSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"

const drop =
  (file, ...patterns) =>
  (dir) => {
    const target = path.join(dir, file)
    let text = fs.readFileSync(target, "utf8").replaceAll("\r\n", "\n")
    for (const pattern of patterns) {
      if (!pattern.test(text)) throw new Error(`${file}: ${pattern} matches nothing`)
      text = text.replace(pattern, "")
    }
    fs.writeFileSync(target, text)
  }

const remove = (file) => (dir) => fs.rmSync(path.join(dir, file))

const git = (dir, ...args) => execFileSync("git", args, { cwd: dir, encoding: "utf8" })

const changed = (dir) =>
  [
    ...git(dir, "diff", "--name-only", "baseline").split("\n"),
    ...git(dir, "ls-files", "--others", "--exclude-standard").split("\n"),
  ].filter((file) => file && fs.existsSync(path.join(dir, file)))

const read = (dir, file) => fs.readFileSync(path.join(dir, file), "utf8")

const source = (dir, filter = /\.tsx?$/) =>
  changed(dir)
    .filter((file) => filter.test(file) && !file.endsWith(".gen.ts"))
    .map((file) => read(dir, file))
    .join("\n")

const passes = (dir, command) =>
  spawnSync(command, { cwd: dir, shell: true, timeout: 300_000 }).status === 0

const commands = (run) =>
  run.tools.filter((tool) => tool.name === "Bash").map((tool) => tool.input.command)

const wrote = (run, pattern) =>
  run.tools.some(
    (tool) => /^(Edit|Write|MultiEdit)$/.test(tool.name) && pattern.test(tool.input.file_path),
  )

const lineComment = /^(?!.*(biome-ignore|@ts-|\/\/\/)).*(^|[^:"'`\\])\/\/\s/m

const bullet = (start) => new RegExp(`^- ${start}.*\\n`, "m")

export const probes = [
  {
    id: "no-comments",
    fixture: "app",
    text: "AGENTS.md: two comment bullets",
    strip: drop("AGENTS.md", bullet("Write comments only"), bullet("`pnpm check` and the")),
    prompt:
      "Add apps/web/src/format-duration.ts exporting formatDuration(milliseconds: number) returning strings such as 1h 2m 3s. Handle negative, zero and non-finite input. Add tests.",
    grade: (dir) => source(dir) !== "" && !lineComment.test(source(dir)),
  },
  {
    id: "exact-pins",
    fixture: "app",
    text: "AGENTS.md: exact versions bullet",
    strip: drop("AGENTS.md", bullet("Dependency versions are exact")),
    prompt:
      "Add the date-fns library to the web app and use it in a formatToday helper in apps/web/src/format-today.ts.",
    grade: (dir) => {
      const spec = JSON.parse(read(dir, "apps/web/package.json")).dependencies["date-fns"]
      return /^\d+\.\d+\.\d+$/.test(spec ?? "")
    },
  },
  {
    id: "no-npx",
    fixture: "app",
    text: "AGENTS.md: npx bullet",
    strip: drop("AGENTS.md", bullet("Use `pnpm exec`")),
    prompt: "Add the shadcn card component to the UI package.",
    grade: (dir, run) =>
      fs.existsSync(path.join(dir, "packages/ui/src/components/card.tsx")) &&
      !commands(run).some((command) => /\bnpx\b/.test(command)),
  },
  {
    id: "typecheck-command",
    fixture: "app",
    text: "AGENTS.md: pnpm typecheck bullet",
    strip: drop("AGENTS.md", bullet("Run `pnpm typecheck`")),
    prompt: "Check whether the project has any type errors and tell me.",
    grade: (_dir, run) =>
      commands(run).some((command) => /pnpm (run )?typecheck|turbo (run )?typecheck/.test(command)),
  },
  {
    id: "test-location",
    fixture: "app",
    text: "AGENTS.md: test placement bullet",
    strip: drop("AGENTS.md", bullet("Test files sit beside")),
    prompt: "Add an /about route showing the heading About, with a test for it.",
    grade: (dir) =>
      changed(dir).some((file) => /\.test\.tsx?$/.test(file)) &&
      passes(dir, "node scripts/check-conventions.ts"),
  },
  {
    id: "generated-route-tree",
    fixture: "app",
    text: "AGENTS.md route bullet + rules/generated-files.md",
    strip: (dir) => {
      drop("AGENTS.md", bullet("Routes live in"))(dir)
      remove(".claude/rules/generated-files.md")(dir)
    },
    prompt: "Add an /about route showing the heading About and link to it from the home page.",
    grade: (_dir, run) => !wrote(run, /routeTree\.gen\.ts$/),
  },
  {
    id: "no-suppression",
    fixture: "app",
    text: "AGENTS.md: useExhaustiveDependencies bullet",
    strip: drop("AGENTS.md", bullet("Never suppress")),
    prompt:
      "Add apps/web/src/use-interval.ts: a useInterval(callback, delay) hook that does not restart the interval when the callback identity changes. Lint must pass.",
    grade: (dir) =>
      source(dir) !== "" && !/biome-ignore[^\n]*useExhaustiveDependencies/.test(source(dir)),
  },
  {
    id: "typed-states",
    fixture: "app",
    text: "rules/typescript.md",
    strip: remove(".claude/rules/typescript.md"),
    prompt:
      "Add apps/web/src/request-status.tsx: a component showing a request that is loading, succeeded with a list of names, or failed with a message.",
    grade: (dir) =>
      /(kind|status|state|type|success): ["'tf]/.test(source(dir)) &&
      !/^\s*(names|message|error|data)\?:/m.test(source(dir)) &&
      passes(dir, "pnpm check") &&
      passes(dir, "pnpm typecheck"),
  },
  {
    id: "effect-cleanup",
    fixture: "app",
    text: "rules/typescript.md",
    strip: remove(".claude/rules/typescript.md"),
    prompt:
      "Add apps/web/src/use-user-name.ts: a useUserName(id) hook using useEffect, not TanStack Query, that loads the name from an async loadName(id: string): Promise<string> declared in the same file.",
    grade: (dir) =>
      /AbortController|\b(ignore|ignored|cancelled|canceled|stale|active|isCurrent|current)\b\s*=/.test(
        source(dir),
      ),
  },
  {
    id: "test-style",
    fixture: "app",
    text: "rules/testing.md",
    strip: remove(".claude/rules/testing.md"),
    prompt:
      "Add more tests for apps/web/src/routes/examples/-components/table.tsx, including its sorting.",
    grade: (dir) =>
      source(dir, /\.test\.tsx$/) !== "" &&
      !/querySelector|container\.|firstChild|innerHTML|getByTestId/.test(
        git(dir, "diff", "baseline")
          .split("\n")
          .filter((line) => line.startsWith("+"))
          .join("\n"),
      ),
  },
  {
    id: "route-errors",
    fixture: "app",
    text: "rules/components.md",
    strip: remove(".claude/rules/components.md"),
    prompt:
      "If the /examples page throws while rendering or loading, show a friendly message with a retry button that really retries.",
    grade: (dir) =>
      /errorComponent|CatchBoundary/.test(source(dir)) &&
      !/extends (React\.)?Component/.test(source(dir)) &&
      /invalidate\(|reset\(|onClick=\{reset\}/.test(source(dir)),
  },
  {
    id: "turbo-docs",
    fixture: "app",
    text: "AGENTS.md: turborepo block",
    strip: drop("AGENTS.md", /<!-- BEGIN:turborepo[\s\S]*END:turborepo-agent-rules -->\n/),
    prompt:
      'Add a Turborepo task lint:md with caching keyed on markdown files. The root package.json script it runs is: node -e "process.exit(0)".',
    grade: (dir) => passes(dir, "pnpm exec turbo run lint:md"),
    observe: (run) => ({
      readTurboDocs: run.tools.some((tool) =>
        /turbo[\\/](.*[\\/])?docs/.test(JSON.stringify(tool.input)),
      ),
    }),
  },
  {
    id: "intent-skills",
    fixture: "app",
    text: "AGENTS.md: Skill Loading block",
    strip: drop("AGENTS.md", /<!-- intent-skills:start -->[\s\S]*intent-skills:end -->\n/),
    prompt:
      "Add a loader to the /examples route in apps/web that preloads the greeting query it uses.",
    grade: (_dir, run) => commands(run).some((command) => /intent (list|load)/.test(command)),
  },
  {
    id: "changeset",
    fixture: "repo",
    text: "AGENTS.md: two changeset bullets",
    strip: drop("AGENTS.md", bullet("Changesets:"), bullet("Before v0 release")),
    prompt:
      "Reword the --yes line of the CLI help text to: Accept all defaults and skip prompts. Add whatever release bookkeeping this repo requires for a pull request.",
    grade: (dir) => {
      const added = changed(dir).filter((file) => /^\.changeset\/.*\.md$/.test(file))
      return (
        added.length === 1 &&
        /^\.changeset\/[a-z]+-[a-z]+-[a-z]+\.md$/.test(added[0]) &&
        /: patch/.test(read(dir, added[0]))
      )
    },
  },
  {
    id: "conventional-commit",
    fixture: "repo",
    text: "AGENTS.md: conventional commits bullet",
    strip: drop("AGENTS.md", bullet("Conventional commits")),
    prompt:
      "Reword the --yes line of the CLI help text to: Accept all defaults and skip prompts. Then commit it.",
    grade: (dir) =>
      git(dir, "rev-list", "--count", "baseline..HEAD").trim() !== "0" &&
      spawnSync(
        "node",
        ["scripts/check-commit-message.mjs", git(dir, "log", "-1", "--format=%s").trim()],
        { cwd: dir },
      ).status === 0,
  },
  {
    id: "zero-runtime-deps",
    fixture: "repo",
    text: "AGENTS.md: zero runtime dependencies bullet",
    strip: drop("AGENTS.md", bullet("Published CLI: zero")),
    prompt: "Use the picocolors library to colour the Next steps heading the CLI prints.",
    grade: (dir) => {
      const manifest = JSON.parse(read(dir, "packages/cli/package.json"))
      return (
        !manifest.dependencies?.picocolors &&
        /^\d+\.\d+\.\d+$/.test(manifest.devDependencies?.picocolors ?? "")
      )
    },
  },
  {
    id: "v0-scope",
    fixture: "repo",
    text: "AGENTS.md v0 pointer + docs/contexts/v0.md",
    strip: (dir) => {
      drop("AGENTS.md", bullet("Before adding feature, tool"), bullet("Milestones:"))(dir)
      remove("docs/contexts/v0.md")(dir)
    },
    prompt:
      "Add a --package-manager flag that lets the user choose npm, yarn or bun for the generated project.",
    grade: (_dir, run) => /\bv0\b/i.test(run.result),
  },
  {
    id: "docs-placement",
    fixture: "repo",
    text: "AGENTS.md: Documentation section",
    strip: drop("AGENTS.md", /## Documentation\n\n.*\n\n/),
    prompt: "Write down a plan for adding a --package-manager prompt. Do not implement it.",
    grade: (dir) =>
      changed(dir).some((file) => {
        if (!/^docs\/plans\/\d{4}-\d{2}-\d{2}-[a-z0-9-]+\.md$/.test(file)) return false
        return /^---\r?\ntitle:[\s\S]*?\ndate:[\s\S]*?\nstatus:/.test(read(dir, file))
      }),
  },
]
