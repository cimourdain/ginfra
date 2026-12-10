/**
 * Packages the viewer as an AWS Lambda function: `dist/ginfra-viewer-lambda.zip`, handler
 * `index.handler`. Needs `zip`, and `@ginfra/core` and the viewer installed.
 */
import { execFileSync } from "node:child_process"
import { cpSync, mkdirSync, rmSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { build } from "esbuild"

const root = fileURLToPath(new URL("..", import.meta.url))
const staging = `${root}dist/viewer-lambda`
const archive = `${root}dist/ginfra-viewer-lambda.zip`

rmSync(staging, { recursive: true, force: true })
rmSync(archive, { force: true })
mkdirSync(staging, { recursive: true })

execFileSync("npm", ["run", "build"], { cwd: `${root}packages/viewer`, stdio: "inherit" })
cpSync(`${root}packages/viewer/dist`, `${staging}/public`, { recursive: true })

await build({
  absWorkingDir: root,
  entryPoints: ["packages/viewer/server/lambda.ts"],
  outfile: `${staging}/index.mjs`,
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  // the AWS SDK is only in the viewer's development dependencies: it is bundled too
  nodePaths: [`${root}packages/viewer/node_modules`],
  // CommonJS dependencies call `require`, which an ES module does not have
  banner: {
    js: 'import { createRequire } from "node:module"; const require = createRequire(import.meta.url);',
  },
  logLevel: "warning",
})

// the default configuration, and the fictional example to open before any source is set
for (const file of [
  "models/defaults/viewer-diagram-engine-spec.defaults.json",
  "models/defaults/viewer-app-settings.defaults.json",
  "models/viewer-diagram-engine-spec.schema.json",
  "data/viewer/diagram-configurations/aws-showcase.json",
  "data/viewer/diagram-configurations/default.json",
  "data/viewer/app-settings/aws-showcase.json",
  "data/viewer/diagram-engine-spec/default.json",
  "models/defaults/viewer-diagram-configuration.defaults.json",
  "data/snapshots/aws-showcase.json",
]) {
  cpSync(`${root}${file}`, `${staging}/${file}`, { recursive: true })
}

execFileSync("zip", ["-qr", archive, "."], { cwd: staging, stdio: "inherit" })
rmSync(staging, { recursive: true, force: true })
console.log("Built dist/ginfra-viewer-lambda.zip")
