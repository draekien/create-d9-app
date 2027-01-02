import { execFileSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"
import { MAJOR_CEILINGS } from "../scripts/refresh/pins.ts"

const root = path.resolve(import.meta.dirname, "../../..")

const tracked = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], {
  cwd: root,
  encoding: "utf8",
})
  .split("\n")
  .filter((file) => file !== "" && fs.existsSync(path.join(root, file)))

const read = (file: string) =>
  fs.readFileSync(path.join(root, file), "utf8").replaceAll("\r\n", "\n")

type Manifest = {
  version?: string
  packageManager?: string
  engines?: { node?: string }
  dependencies?: Record<string, string>
  devDependencies?: Record<string, string>
  optionalDependencies?: Record<string, string>
  peerDependencies?: Record<string, string>
}

const manifest = (file: string) => JSON.parse(read(file)) as Manifest

const exact = /^\d+\.\d+\.\d+(-[\w.-]+)?$/

describe("pins", () => {
  it.each(tracked.filter((file) => path.basename(file) === "package.json"))(
    "%s pins exact versions",
    (file) => {
      const { dependencies, devDependencies, optionalDependencies, packageManager } = manifest(file)
      const ranged = Object.entries({
        ...dependencies,
        ...devDependencies,
        ...optionalDependencies,
      }).filter(([, spec]) => !exact.test(spec) && !spec.startsWith("workspace:"))
      expect(ranged).toEqual([])
      expect(packageManager?.split("@")[1] ?? "0.0.0").toMatch(exact)
    },
  )

  it("pins every package run by an integration", () => {
    const text = read("packages/cli/templates/integrations.json")
    const specs = [...text.matchAll(/"((?:@[\w.-]+\/)?[a-z][\w.-]*)@([^"/]+)"/g)]
    expect(specs.filter(([, , version]) => !exact.test(version as string))).toEqual([])
  })
})

describe("published CLI", () => {
  it("has no runtime dependencies, because every create run downloads the package", () => {
    const { dependencies, peerDependencies, optionalDependencies } = manifest(
      "packages/cli/package.json",
    )
    expect({ ...dependencies, ...peerDependencies, ...optionalDependencies }).toEqual({})
  })

  it("states one Node floor in engines, index.js, @types/node and the refresh ceiling", () => {
    const { engines, devDependencies } = manifest("packages/cli/package.json")
    const floor = Number(engines?.node?.match(/^>=(\d+)/)?.[1])
    expect(floor).toBeGreaterThan(0)
    expect(read("packages/cli/index.js")).toContain(`major < ${floor}`)
    expect(Number(devDependencies?.["@types/node"]?.split(".")[0])).toBe(floor)
    expect(MAJOR_CEILINGS["@types/node"]).toBe(floor)
  })
})

describe("changesets", () => {
  const prerelease = manifest("packages/cli/package.json").version?.startsWith("0.0.")

  it.runIf(prerelease)("are all patch while the CLI is at 0.0.x", () => {
    const bumps = tracked
      .filter((file) => /^\.changeset\/(?!README).*\.md$/.test(file))
      .flatMap((file) =>
        [...(read(file).split("---")[1] ?? "").matchAll(/:\s*(major|minor)\b/g)].map(
          (match) => `${file}: ${match[1]}`,
        ),
      )
    expect(bumps).toEqual([])
  })
})

const frontmatter = (file: string) =>
  Object.fromEntries(
    [...(read(file).match(/^---\n([\s\S]*?)\n---/)?.[1] ?? "").matchAll(/^([\w-]+):(.*)$/gm)].map(
      (match) => [match[1] as string, (match[2] as string).replace(/\s+#.*$/, "").trim()],
    ),
  )

const under = (directory: string) =>
  tracked.filter((file) => file.startsWith(`${directory}/`) && file.endsWith(".md"))

describe("docs/", () => {
  it("has no directory besides adr, references, explorations, plans and contexts", () => {
    const stray = tracked.filter(
      (file) =>
        file.startsWith("docs/") &&
        !/^docs\/((adr|references|explorations|plans|contexts)\/|(AGENTS|CLAUDE)\.md$)/.test(file),
    )
    expect(stray).toEqual([])
  })

  it.each([...under("docs/plans"), ...under("docs/explorations")])(
    "%s has a dated name and title, date and status frontmatter",
    (file) => {
      const date = path.basename(file).match(/^(\d{4}-\d{2}-\d{2})-[a-z0-9-]+\.md$/)?.[1]
      const fields = frontmatter(file)
      expect(date).toBeDefined()
      expect(fields.date).toBe(date)
      expect(fields.title).toBeTruthy()
      expect(["active", "superseded", "done"]).toContain(fields.status)
    },
  )

  const records = under("docs/adr").filter((file) => /\/\d{4}-[^/]+\.md$/.test(file))

  it("numbers every ADR uniquely", () => {
    const ids = records.map((file) => path.basename(file).slice(0, 4))
    expect(new Set(ids).size).toBe(ids.length)
  })

  it.each(records)("%s has frontmatter that matches its name", (file) => {
    const fields = frontmatter(file)
    const slug = fields.title
      ?.toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
    expect(path.basename(file)).toBe(`${fields.id}-${slug}.md`)
    expect(["proposed", "accepted", "superseded", "deprecated"]).toContain(fields.status)
    expect(fields.date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    const links = [fields.supersedes, fields["superseded-by"]].filter(Boolean)
    expect(records).toEqual(expect.arrayContaining(links.map((link) => `docs/adr/${link}.md`)))
  })

  it.each(under("docs/contexts"))(
    "%s says when to read it and is linked from AGENTS.md",
    (file) => {
      expect(read(file).split("\n")[2]).toMatch(/^Read before /)
      expect(read("AGENTS.md")).toContain(`\`${file}\``)
    },
  )
})

const guidance = tracked.filter((file) =>
  /^(AGENTS\.md|docs\/AGENTS\.md|docs\/adr\/AGENTS\.md|docs\/contexts\/.+\.md)$/.test(file),
)

describe("agent guidance", () => {
  it.each(guidance)("%s names only files that exist", (file) => {
    const ownProse = read(file).replace(/<!-- BEGIN:[\s\S]*?<!-- END:[\w-]+ -->/g, "")
    const missing = [...ownProse.matchAll(/`([\w.@-]+(?:\/[\w.@-]+)+\/?)`/g)]
      .map((match) => match[1] as string)
      .filter((target) => /(\.[a-z]+|\/)$/.test(target) && !target.startsWith("@"))
      .filter((target) =>
        ["", "packages/cli", "packages/cli/templates", "packages/cli/templates/base", "docs"].every(
          (base) => !fs.existsSync(path.join(root, base, target)),
        ),
      )
    expect(missing).toEqual([])
  })

  it.each(guidance)("%s states current behaviour only", (file) => {
    const prose = read(file).replace(/`[^`\n]*`|"[^"\n]*"/g, "")
    expect(prose.match(/\b(previously|renamed from|migrated off|no longer)\b/gi)).toBeNull()
  })
})

describe("commit messages", () => {
  const check = (message: string) => {
    try {
      execFileSync("node", [path.join(root, "scripts/check-commit-message.mjs"), message], {
        stdio: "pipe",
      })
      return true
    } catch {
      return false
    }
  }

  it.each([
    "feat: add --yes flag",
    "chore(templates)!: bump vite to 9.0.0",
    "chore: version packages",
    "Merge branch 'main' into feat/x",
  ])("accepts %s", (message) => {
    expect(check(message)).toBe(true)
  })

  it.each(["add --yes flag", "Feat: add flag", "feat:add flag", "wip"])("rejects %s", (message) => {
    expect(check(message)).toBe(false)
  })
})
