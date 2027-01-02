import { readdirSync, readFileSync } from "node:fs"

const ignoredDirs = new Set(["node_modules", "dist", ".output", ".nitro", ".tanstack", ".turbo"])

const walk = (dir: string): string[] => {
  try {
    return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
      ignoredDirs.has(entry.name)
        ? []
        : entry.isDirectory()
          ? walk(`${dir}/${entry.name}`)
          : [`${dir}/${entry.name}`]
    )
  } catch {
    return []
  }
}

const files = [...walk("apps"), ...walk("packages")]
const exact = /^\d+\.\d+\.\d+(-[\w.-]+)?$/
const local = /^(workspace|catalog|file|link|npm|git[+:]|https?):/
const violations: string[] = []

for (const file of ["package.json", ...files.filter((file) => file.endsWith("/package.json"))]) {
  const { dependencies, devDependencies, optionalDependencies } = JSON.parse(
    readFileSync(file, "utf8")
  )
  for (const [name, spec] of Object.entries<string>({
    ...dependencies,
    ...devDependencies,
    ...optionalDependencies,
  })) {
    if (exact.test(spec) || local.test(spec)) continue
    violations.push(`${file}: "${name}": "${spec}" is not an exact version; write "x.y.z"`)
  }
}

for (const file of files.filter((file) => /\.(ts|tsx)$/.test(file))) {
  const route = file.match(/\/src\/routes\/(.+)$/)?.[1]
  if (route && /\.(test|spec)\.tsx?$/.test(route) && !/(^|\/)-/.test(route)) {
    violations.push(
      `${file}: test file is read as a route; move it into a "-" prefixed folder such as -components/`
    )
  }
  if (/biome-ignore[^\n]*useExhaustiveDependencies/.test(readFileSync(file, "utf8"))) {
    violations.push(`${file}: do not suppress useExhaustiveDependencies; fix the dependency list`)
  }
}

for (const violation of violations) console.log(violation)
if (violations.length > 0) process.exit(1)
