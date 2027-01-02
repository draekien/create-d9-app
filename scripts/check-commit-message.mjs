import { readFileSync } from "node:fs"

const [first, second] = process.argv.slice(2)
const message = first === "--file" ? readFileSync(second, "utf8") : (first ?? "")
const subject = message.split("\n").find((line) => !line.startsWith("#")) ?? ""

const conventional =
  /^(build|chore|ci|docs|feat|fix|perf|refactor|revert|style|test)(\([\w./-]+\))?!?: \S/

if (!conventional.test(subject) && !/^(Merge |Revert "|fixup! |squash! )/.test(subject)) {
  console.error(
    `Not a Conventional Commit: "${subject}"\nUse <type>(<scope>)?: <summary>, e.g. "fix: reject non-empty target directory".`,
  )
  process.exit(1)
}
