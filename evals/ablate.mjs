import { execFile, execFileSync, spawn } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { parseArgs, promisify } from "node:util"
import { probes } from "./probes.mjs"

const { values } = parseArgs({
  options: {
    app: { type: "string" },
    repo: { type: "string", default: "." },
    out: { type: "string" },
    only: { type: "string" },
    arms: { type: "string", default: "with,without" },
    runs: { type: "string", default: "4" },
    model: { type: "string", default: "claude-sonnet-5-6" },
    concurrency: { type: "string", default: "4" },
    budget: { type: "string", default: "40" },
  },
})

if (!values.app || !values.out) {
  console.error(
    "Usage: node evals/ablate.mjs --app <scaffolded project> --out <results.jsonl> [--repo .] [--only id,id] [--arms with,without] [--runs 4] [--model id] [--concurrency 4] [--budget usd]",
  )
  process.exit(1)
}

const run = promisify(execFile)
const work = fs.mkdtempSync(path.join(os.tmpdir(), "d9-ablate-"))

const fixtureFiles = (root) =>
  execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], {
    cwd: root,
    encoding: "utf8",
  })
    .split("\n")
    .filter((file) => file && !file.startsWith("evals/") && fs.existsSync(path.join(root, file)))

const sources = {
  app: { root: path.resolve(values.app), files: fixtureFiles(path.resolve(values.app)) },
  repo: { root: path.resolve(values.repo), files: fixtureFiles(path.resolve(values.repo)) },
}

const home = os.homedir()
const settings = JSON.stringify({
  claudeMdExcludes: [`${home.replaceAll("\\", "/")}/.claude/**`, `${home}\\.claude\\**`],
})

const allowed = [
  "Read",
  "Edit",
  "Write",
  "Glob",
  "Grep",
  "Skill",
  "Bash(pnpm:*)",
  "Bash(node:*)",
  "Bash(git:*)",
  "Bash(npm view:*)",
  "Bash(ls:*)",
  "Bash(cat:*)",
]

const prepare = async (probe, arm, index) => {
  const dir = path.join(work, `${probe.id}-${arm}-${index}`)
  const source = sources[probe.fixture]
  for (const file of source.files) {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true })
    fs.copyFileSync(path.join(source.root, file), path.join(dir, file))
  }
  if (arm === "without") probe.strip(dir)
  const git = (...args) => run("git", args, { cwd: dir })
  await git("init", "-q")
  await git("config", "user.name", "eval")
  await git("config", "user.email", "eval@example.invalid")
  await git("config", "core.autocrlf", "false")
  await run("pnpm install --offline --frozen-lockfile", { cwd: dir, shell: true })
  await git("add", "-A")
  await git("commit", "-q", "--no-verify", "-m", "chore: baseline")
  await git("tag", "baseline")
  return dir
}

const claude = (dir, prompt) =>
  new Promise((resolve) => {
    const child = spawn(
      "claude",
      [
        "-p",
        "--model",
        values.model,
        "--setting-sources",
        "project",
        "--settings",
        settings,
        "--strict-mcp-config",
        "--permission-mode",
        "acceptEdits",
        "--max-budget-usd",
        "1.5",
        "--output-format",
        "stream-json",
        "--verbose",
        "--allowedTools",
        ...allowed,
      ],
      { cwd: dir, env: { ...process.env, CLAUDE_CODE_DISABLE_AUTO_MEMORY: "1" } },
    )
    let stdout = ""
    const timer = setTimeout(() => child.kill(), 600_000)
    child.stdout.on("data", (chunk) => {
      stdout += chunk
    })
    child.on("close", () => {
      clearTimeout(timer)
      const events = stdout
        .split("\n")
        .filter((line) => line.startsWith("{"))
        .map((line) => JSON.parse(line))
      const final = events.find((event) => event.type === "result")
      resolve({
        stdout,
        completed: final?.subtype === "success",
        result: final?.result ?? "",
        cost: final?.total_cost_usd ?? 0,
        turns: final?.num_turns ?? 0,
        denials: final?.permission_denials?.length ?? 0,
        tools: events
          .filter((event) => event.type === "assistant")
          .flatMap((event) => event.message.content)
          .filter((block) => block.type === "tool_use"),
      })
    })
    child.stdin.end(prompt)
  })

const selected = values.only?.split(",")
const done = new Set(
  fs.existsSync(values.out)
    ? fs
        .readFileSync(values.out, "utf8")
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line))
        .filter((record) => record.completed)
        .map((record) => `${record.probe} ${record.arm} ${record.index}`)
    : [],
)
const jobs = Array.from({ length: Number(values.runs) }, (_, index) => index).flatMap((index) =>
  probes
    .filter((probe) => !selected || selected.includes(probe.id))
    .flatMap((probe) => values.arms.split(",").map((arm) => ({ probe, arm, index })))
    .filter((job) => !done.has(`${job.probe.id} ${job.arm} ${index}`)),
)

let spent = 0

const worker = async () => {
  for (let job = jobs.shift(); job; job = jobs.shift()) {
    if (spent >= Number(values.budget)) return
    const { probe, arm, index } = job
    const record = { probe: probe.id, arm, index, model: values.model }
    try {
      const dir = await prepare(probe, arm, index)
      const result = await claude(dir, probe.prompt)
      spent += result.cost
      fs.writeFileSync(path.join(work, `${probe.id}-${arm}-${index}.jsonl`), result.stdout)
      Object.assign(record, {
        completed: result.completed,
        pass: result.completed && Boolean(probe.grade(dir, result)),
        cost: result.cost,
        turns: result.turns,
        denials: result.denials,
        ...probe.observe?.(result),
      })
      try {
        fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 })
      } catch {
        console.error(`left behind: ${dir}`)
      }
    } catch (error) {
      record.error = String(error.message ?? error).slice(0, 300)
    }
    fs.appendFileSync(values.out, `${JSON.stringify(record)}\n`)
    console.log(JSON.stringify(record))
  }
}

console.log(`transcripts: ${work}; ${jobs.length} runs`)
await Promise.all(Array.from({ length: Number(values.concurrency) }, worker))
console.log(`spent $${spent.toFixed(2)}`)
