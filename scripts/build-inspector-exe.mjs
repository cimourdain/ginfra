/**
 * Builds the inspector as a single executable (Node "SEA") for the system running the script:
 * `dist/ginfra-inspector-<platform>-<arch>[.exe]`. Needs `@ginfra/core` and the inspector installed.
 */
import { execFileSync } from "node:child_process"
import { mkdirSync, rmSync, writeFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { build } from "esbuild"
import { processingVersion } from "../packages/core/src/processing-version.ts"

const root = fileURLToPath(new URL("..", import.meta.url))
const platform = { linux: "linux", darwin: "macos", win32: "windows" }[process.platform]
const extension = process.platform === "win32" ? ".exe" : ""
const output = `dist/ginfra-inspector-${platform}-${process.arch}${extension}`
const bundle = "dist/inspector-bundle.cjs"
const seaConfig = "dist/sea-config.json"

mkdirSync(`${root}dist`, { recursive: true })
await build({
  absWorkingDir: root,
  entryPoints: ["packages/inspector/src/cli.ts"],
  outfile: bundle,
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node26",
  alias: { "@ginfra/core": "./packages/core/src/index.ts" },
  define: { GINFRA_PROCESSING_VERSION: JSON.stringify(processingVersion()) },
  // `import.meta.url` is only read when not running as an executable
  logOverride: { "empty-import-meta": "silent" },
  logLevel: "warning",
})
writeFileSync(
  `${root}${seaConfig}`,
  JSON.stringify({ main: bundle, output, disableExperimentalSEAWarning: true })
)
execFileSync(process.execPath, ["--build-sea", seaConfig], { cwd: root, stdio: "inherit" })
// macOS refuses to run an unsigned binary: sign it ad hoc
if (process.platform === "darwin") {
  execFileSync("codesign", ["--sign", "-", "--force", output], { cwd: root, stdio: "inherit" })
}
rmSync(`${root}${bundle}`)
rmSync(`${root}${seaConfig}`)
console.log(`Built ${output}`)
