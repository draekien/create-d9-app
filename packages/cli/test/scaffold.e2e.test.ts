import { execSync, spawnSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import { afterAll, beforeAll, expect, test } from "vitest"
import { scratchRoot } from "./scratch-root.ts"

const cliRoot = path.resolve(import.meta.dirname, "..")
const ignoredDirs = new Set(["node_modules", ".turbo", "dist", ".output", ".nitro", ".tanstack"])
const scaffoldTimeSkills = [
  "shadcn",
  "turborepo",
  "motion",
  "hugeicons",
  "tanstack-data-loading",
  "playwright-cli",
]

function isScaffoldTimeSkillFile(file: string) {
  return (
    file === "skills-lock.json" ||
    scaffoldTimeSkills.some(
      (skill) =>
        file.startsWith(`.agents/skills/${skill}/`) || file.startsWith(`.claude/skills/${skill}/`),
    )
  )
}

let tmpRoot: string
let appDir: string

function run(command: string, args: string[], cwd: string, env?: NodeJS.ProcessEnv) {
  const result = spawnSync([command, ...args.map((arg) => `"${arg}"`)].join(" "), {
    cwd,
    env: { ...process.env, ...env },
    encoding: "utf8",
    shell: true,
  })
  return { status: result.status, output: `${result.stdout}${result.stderr}` }
}

function listFiles(dir: string, base = dir): string[] {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap((entry) => {
      if (ignoredDirs.has(entry.name)) return []
      const full = path.join(dir, entry.name)
      return entry.isDirectory()
        ? listFiles(full, base)
        : [path.relative(base, full).split(path.sep).join("/")]
    })
    .sort()
}

function dependencyMaps(files: string[]) {
  return Object.fromEntries(
    files
      .filter((file) => path.posix.basename(file) === "package.json")
      .map((file) => {
        const pkg = JSON.parse(fs.readFileSync(path.join(appDir, file), "utf8"))
        return [file, { dependencies: pkg.dependencies, devDependencies: pkg.devDependencies }]
      }),
  )
}

beforeAll(() => {
  tmpRoot = fs.mkdtempSync(path.join(scratchRoot(), "d9-e2e-"))
  appDir = path.join(tmpRoot, "app")
  const pnpmVersion = execSync("pnpm --version", { encoding: "utf8" }).trim()

  const build = run("pnpm", ["build"], cliRoot)
  expect(build.status, build.output).toBe(0)

  const scaffold = run(
    "node",
    [path.join(cliRoot, "index.js"), appDir, "--yes", "--no-git"],
    tmpRoot,
    { npm_config_user_agent: `pnpm/${pnpmVersion}` },
  )
  expect(scaffold.status, scaffold.output).toBe(0)
  process.stdout.write(`e2e scaffold output: ${appDir}\n`)
}, 600_000)

afterAll(() => {
  fs.rmSync(tmpRoot, { recursive: true, force: true, maxRetries: 5 })
}, 120_000)

test("scaffolded project has the expected files and dependencies", () => {
  const files = listFiles(appDir)
  expect(files.filter((file) => !isScaffoldTimeSkillFile(file))).toMatchSnapshot("files")
  expect(dependencyMaps(files)).toMatchSnapshot("dependencies")
})

test.each(scaffoldTimeSkills.flatMap((skill) => [".agents", ".claude"].map((dir) => [dir, skill])))(
  "%s/skills/%s/SKILL.md is installed at scaffold time",
  (dir, skill) => {
    expect(fs.existsSync(path.join(appDir, dir, "skills", skill, "SKILL.md"))).toBe(true)
  },
)

test("skills-lock.json records hugeicons under its GitHub source", () => {
  const lock = JSON.parse(fs.readFileSync(path.join(appDir, "skills-lock.json"), "utf8"))
  expect(lock.skills.hugeicons).toMatchObject({
    source: "hugeicons/hugeicons",
    sourceType: "github",
    skillPath: "skills/hugeicons/SKILL.md",
  })
})

test(".gitignore ignores .playwright-cli/ when playwright-cli is selected", () => {
  expect(fs.readFileSync(path.join(appDir, ".gitignore"), "utf8")).toContain("\n.playwright-cli/\n")
})

test.each(["build", "typecheck", "test", "check"])(
  "pnpm %s exits 0 in the scaffolded project",
  (script) => {
    const result = run("pnpm", [script], appDir)
    expect(result.status, result.output).toBe(0)
  },
  300_000,
)

test("pnpm exec intent list lists TanStack skills", () => {
  const result = run("pnpm", ["exec", "intent", "list", "--no-notices"], appDir)
  expect(result.status, result.output).toBe(0)
  expect(result.output).toContain("@tanstack/react-start")
  expect(result.output).toContain("pnpm exec intent load @tanstack/")
})

test("pnpm check exits 0 until a line comment is added to an apps/web source file", () => {
  const clean = run("pnpm", ["check"], appDir)
  expect(clean.status, clean.output).toBe(0)
  expect(clean.output).not.toMatch(/Found \d+ warning/)

  const file = path.join(appDir, "apps", "web", "src", "home.tsx")
  const original = fs.readFileSync(file, "utf8")
  try {
    fs.writeFileSync(file, `${original}\n// note\n`)
    const dirty = run("pnpm", ["check"], appDir)
    expect(dirty.status, dirty.output).not.toBe(0)
    expect(dirty.output).toContain("apps/web/src/home.tsx")
  } finally {
    fs.writeFileSync(file, original)
  }
}, 300_000)

function scaffoldWith(name: string, ...flags: string[]) {
  const dir = path.join(tmpRoot, name)
  const result = run(
    "node",
    [path.join(cliRoot, "index.js"), dir, "--yes", "--no-git", "--no-install", ...flags],
    tmpRoot,
    { npm_config_user_agent: `pnpm/${execSync("pnpm --version", { encoding: "utf8" }).trim()}` },
  )
  expect(result.status, result.output).toBe(0)
  return dir
}

function readIfPresent(file: string) {
  return fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null
}

function integrationFiles(dir: string) {
  const agents = readIfPresent(path.join(dir, "AGENTS.md")) ?? ""
  const start = agents.indexOf("## Codex MCP servers")
  const rest = start === -1 ? "" : agents.slice(start + 1)
  const next = rest.search(/\n## /)
  return {
    mcp: readIfPresent(path.join(dir, ".mcp.json")),
    cursorMcp: readIfPresent(path.join(dir, ".cursor", "mcp.json")),
    cursorRuleExists: fs.existsSync(path.join(dir, ".cursor", "rules", "motion.mdc")),
    codexSection:
      start === -1 ? null : agents.slice(start, next === -1 ? undefined : start + 1 + next),
  }
}

test("--integrations none writes no MCP, Cursor or Codex integration files", () => {
  const dir = scaffoldWith("none", "--integrations", "none")
  const files = integrationFiles(dir)
  expect(files.mcp).toBeNull()
  expect(fs.existsSync(path.join(dir, ".cursor"))).toBe(false)
  expect(files.codexSection).toBeNull()
  expect(fs.existsSync(path.join(dir, ".claude", "skills", "playwright-cli"))).toBe(false)
  expect(fs.readFileSync(path.join(dir, ".gitignore"), "utf8")).not.toContain(".playwright-cli/")
  expect(files).toMatchSnapshot("integrations-none")
}, 120_000)

test("--integrations shadcn,motion-plus,motion-cursor-rule writes the selected integration files", () => {
  const dir = scaffoldWith("explicit", "--integrations", "shadcn,motion-plus,motion-cursor-rule")
  const files = integrationFiles(dir)
  expect(files.cursorRuleExists).toBe(true)
  expect(files.codexSection).toContain("`motion-plus` needs a Motion+ sign-in.")
  expect(files).toMatchSnapshot("integrations-explicit")

  const install = run("pnpm", ["install"], dir)
  expect(install.status, install.output).toBe(0)
  const check = run("pnpm", ["check"], dir)
  expect(check.status, check.output).toBe(0)
}, 600_000)

test("--integrations draekien/design-system installs the skill and tells agents to build with it", () => {
  const dir = scaffoldWith("design-system", "--integrations", "draekien/design-system")
  for (const agentDir of [".agents", ".claude"]) {
    const skill = path.join(dir, agentDir, "skills", "using-design-system", "SKILL.md")
    expect(fs.existsSync(skill), skill).toBe(true)
  }
  expect(fs.readFileSync(path.join(dir, "AGENTS.md"), "utf8")).toContain("## Design system")
  expect(fs.readFileSync(path.join(appDir, "AGENTS.md"), "utf8")).not.toContain("## Design system")
}, 300_000)

test("--data-files directory scaffolds a project whose scripts exit 0", () => {
  const dir = scaffoldWith("directory", "--data-files", "directory")
  expect(
    fs.existsSync(
      path.join(
        dir,
        "apps",
        "web",
        "src",
        "routes",
        "examples",
        "-components",
        "queries",
        "greeting.ts",
      ),
    ),
  ).toBe(true)

  const install = run("pnpm", ["install"], dir)
  expect(install.status, install.output).toBe(0)
  for (const script of ["check", "typecheck", "test", "build"]) {
    const result = run("pnpm", [script], dir)
    expect(result.status, `${script}\n${result.output}`).toBe(0)
  }
}, 900_000)
