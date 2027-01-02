import { execFileSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"

const root = path.resolve(import.meta.dirname, "../../..")
const templates = path.resolve(import.meta.dirname, "../templates/base")
const skill = path.join(root, "skills/upgrade-dependencies")

const copies = fs
  .readdirSync(skill)
  .flatMap((file) => [".agents", ".claude"].map((agentDir) => [agentDir, file] as const))

it.each(copies)(
  "templates/base/%s/skills/upgrade-dependencies/%s equals the source byte for byte",
  (agentDir, file) => {
    const copy = fs.readFileSync(
      path.join(templates, agentDir, "skills/upgrade-dependencies", file),
    )
    expect(copy.equals(fs.readFileSync(path.join(skill, file)))).toBe(true)
  },
)

describe("find-upgrades.mjs", () => {
  const day = 24 * 60 * 60 * 1000
  const ago = (days: number) => new Date(Date.now() - days * day).toISOString()

  const find = (pin: string, versions: string[] | string, latest: string, young: string[] = []) => {
    const time = Object.fromEntries(
      [versions].flat().map((version) => [version, ago(young.includes(version) ? 0 : 30)]),
    )
    return JSON.parse(
      execFileSync("node", [path.join(skill, "find-upgrades.mjs"), pin, "1440"], {
        input: JSON.stringify({ versions, time, "dist-tags": { latest } }),
        encoding: "utf8",
      }),
    ) as unknown
  }

  it.each([
    [
      "takes the highest patch and reports the newer major separately",
      find("5.9.2", ["5.9.2", "5.9.3", "6.0.2"], "6.0.2"),
      { upgrade: "5.9.3", type: "patch", major: "6.0.2" },
    ],
    [
      "ignores versions above dist-tags.latest",
      find("6.0.2", ["6.0.2", "6.0.3"], "6.0.2"),
      { upgrade: null, type: null, major: null },
    ],
    [
      "ignores prereleases and versions younger than the minimum age",
      find("1.0.0", ["1.0.0", "1.1.0", "1.2.0-beta", "1.3.0"], "1.3.0", ["1.3.0"]),
      { upgrade: "1.1.0", type: "minor", major: null },
    ],
    [
      "treats a 0.x minor bump as a major",
      find("0.13.0", ["0.13.0", "0.13.1", "0.14.0"], "0.14.0"),
      { upgrade: "0.13.1", type: "patch", major: "0.14.0" },
    ],
    [
      "accepts the string npm returns for a package with one version",
      find("1.0.0", "1.0.0", "1.0.0"),
      { upgrade: null, type: null, major: null },
    ],
  ])("%s", (_name, actual, expected) => {
    expect(actual).toEqual(expected)
  })
})
