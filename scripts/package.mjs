import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { copyFile, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const root = fileURLToPath(new URL("../", import.meta.url))
const cwd = await mkdtemp(join(tmpdir(), "web-animations-consumer-"))
const npm = process.platform === "win32" ? "npm.cmd" : "npm"
try {
  const [tarball] = JSON.parse(
    execFileSync(npm, ["pack", "--ignore-scripts", "--json", "--pack-destination", cwd], {
      cwd: root,
      encoding: "utf8",
    }),
  )
  const files = tarball.files.map((f) => f.path)
  for (const name of ["dist/index.js", "dist/index.d.ts", "README.md", "LICENSE", "examples/timeline.mjs"])
    assert.ok(files.includes(name), name)
  assert.ok(files.every((f) => !f.startsWith("node_modules/") && !f.startsWith("test/")))
  await writeFile(join(cwd, "package.json"), JSON.stringify({ private: true, type: "module" }))
  execFileSync(
    npm,
    ["install", "--offline", "--ignore-scripts", "--no-audit", "--no-fund", "./" + tarball.filename],
    { cwd, stdio: "inherit" },
  )
  await copyFile(join(root, "test/api.ts"), join(cwd, "api.ts"))
  execFileSync(
    process.execPath,
    [
      join(root, "node_modules/typescript/bin/tsc"),
      "--strict",
      "--target",
      "ES2023",
      "--module",
      "NodeNext",
      "--lib",
      "ES2023",
      "api.ts",
    ],
    { cwd, stdio: "inherit" },
  )
  execFileSync(process.execPath, ["api.js"], { cwd, stdio: "inherit" })
  const demo = execFileSync(
    process.execPath,
    ["node_modules/web-animations-typescript/examples/timeline.mjs"],
    { cwd, encoding: "utf8" },
  )
  assert.match(demo, /translateX\(80px\)/)
  console.log("Packaged ESM, strict TypeScript and CSS example checks passed")
} finally {
  await rm(cwd, { recursive: true, force: true })
}
