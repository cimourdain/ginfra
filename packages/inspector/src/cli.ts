#!/usr/bin/env node
import { Logger } from "@ginfra/core"
import { Command } from "commander"
import { randomUUID } from "node:crypto"
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { isSea } from "node:sea"
import { fileURLToPath } from "node:url"
import { inspectAws } from "./aws/inspect.js"
import { checkInspection, loadInspectorConfig, parseTagFilters } from "./config.js"
import { loadProjectEnv, processSnapshotFile } from "./process.js"

// the executable has no repository around it: `models/` and `data/snapshots/` are those of the current folder
const projectRoot = isSea() ? process.cwd() : fileURLToPath(new URL("../../../", import.meta.url))
const PROVIDER = "Amazon Web Services"

/**
 * The base configuration: `data/inspector/config/default.json`, which extends the defaults of
 * `models/defaults`; those alone when the file is missing (the executable runs from any folder).
 */
function defaultConfigPaths(): string[] {
  const base = join(projectRoot, "data", "inspector", "config", "default.json")
  if (existsSync(base)) return [base]
  const configDir = join(projectRoot, "models", "defaults")
  try {
    return readdirSync(configDir)
      .filter((f) => f.startsWith("inspector-config.defaults"))
      .sort()
      .map((f) => join(configDir, f))
  } catch {
    return []
  }
}

const list = (raw: string | undefined) =>
  (raw ?? "")
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean)

/** Builds the processed result of a snapshot file for the viewer. */
async function processForViewer(snapshotPath: string): Promise<void> {
  loadProjectEnv(projectRoot)
  // the processing traces every group and link it generates
  Logger.quiet = true
  const output = await processSnapshotFile(snapshotPath, {
    root: projectRoot,
    overridesBase: isSea() ? projectRoot : join(projectRoot, "packages", "viewer"),
    env: process.env,
    log: (m) => console.log(m),
  })
  console.log(`✓ processed result written to ${output}`)
}

const program = new Command()
program
  .name("ginfra-inspector")
  .description("Inspect AWS infrastructure and emit a structured JSON snapshot")
  .version("0.0.0") // x-release-please-version

program
  .command("scan")
  .description("Scan AWS resources and write a snapshot file")
  .option("-n, --name <name>", "Snapshot name")
  .option("-c, --cloud-provider <provider>", "Cloud provider", "aws")
  .option(
    "-i, --cloud-provider-inspection <inspection>",
    "Name of the inspection to run: its key in cloudProvidersInspections.aws",
    "default"
  )
  .option("-f, --config-files-paths <paths>", "Comma-separated config file paths", "")
  .option(
    "-t, --tag <Key=Value...>",
    "Tag filter, replaces the ones of the inspection (repeatable)",
    (v, all: string[] = []) => [...all, v]
  )
  .option("-o, --output <file>", "Output file path", "")
  .option("-p, --process", "Also build the processed result of the snapshot for the viewer")
  .action(async (opts) => {
    if (opts.cloudProvider !== "aws") {
      throw new Error(
        `Unsupported cloud provider: "${opts.cloudProvider}". Only "aws" is supported.`
      )
    }
    const timestamp = new Date().toISOString().replace(/[:.]/g, "-").replace("T", "_").slice(0, 19)
    const config = await loadInspectorConfig([
      ...defaultConfigPaths(),
      ...list(opts.configFilesPaths),
      ...list(process.env.INSPECTOR_SPECS_OVERRIDES),
    ])

    const inspectionName: string = opts.cloudProviderInspection
    const inspection = checkInspection(
      inspectionName,
      config.cloudProvidersInspections?.aws?.[inspectionName]
    )
    if (opts.tag?.length) inspection.filters = { tags: parseTagFilters(opts.tag) }

    const name = opts.name ?? `${config.namePrefix ?? randomUUID()}-${timestamp}`
    const snapshotPath = opts.output || join(projectRoot, "data", "snapshots", `${timestamp}.json`)
    console.log(`Running the inspection "${inspectionName}"…`)

    const { result, warnings } = await inspectAws(inspection, {
      accountName: inspectionName,
      log: (m) => console.log(m),
    })

    const snapshot = {
      version: 1,
      name,
      generatedAt: result.generatedAt,
      [PROVIDER]: { [inspectionName]: { config: inspection, result } },
    }
    mkdirSync(dirname(snapshotPath), { recursive: true })
    writeFileSync(snapshotPath, JSON.stringify(snapshot, null, 2) + "\n")

    console.log(
      `\n✓ ${Object.keys(result.resources).length} resource(s) written to ${snapshotPath}`
    )
    if (warnings.length) console.log(`  ${warnings.length} warning(s), see above`)
    if (opts.process) await processForViewer(snapshotPath)
  })

program
  .command("process")
  .description("Build the processed result of a snapshot file, for the viewer to open it faster")
  .argument("<snapshot>", "Snapshot file path")
  .action(processForViewer)

program.parseAsync().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
