import { readFileSync } from "node:fs"

const [pin, minAge] = process.argv.slice(2)
const { versions, time, "dist-tags": tags } = JSON.parse(readFileSync(0, "utf8"))

const parse = (version) => version.split(".").map(Number)
const line = ([major, minor, patch]) =>
  (major ? [major] : minor ? [0, minor] : [0, 0, patch]).join(".")
const newer = (a, b) => {
  const index = a.findIndex((part, i) => part !== b[i])
  return index >= 0 && a[index] > b[index]
}

const cutoff = Date.now() - minAge * 60000
const latest = parse(tags.latest)
const old = parse(pin)
let upgrade = null
let major = null

for (const version of [versions].flat()) {
  if (version.includes("-") || Date.parse(time[version]) > cutoff) continue
  const candidate = parse(version)
  if (newer(candidate, latest) || !newer(candidate, old)) continue
  if (line(candidate) === line(old)) {
    if (!upgrade || newer(candidate, parse(upgrade))) upgrade = version
  } else if (!major || newer(candidate, parse(major))) major = version
}

const type = upgrade && (parse(upgrade)[1] !== old[1] ? "minor" : "patch")
console.log(JSON.stringify({ upgrade, type, major }))
