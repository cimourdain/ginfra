#!/usr/bin/env node
import { Command } from "commander"
import { randomUUID } from "node:crypto"
import { mkdirSync, readdirSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { isSea } from "node:sea"
import { fileURLToPath } from "node:url"
import { inspectAws } from "./aws/inspect.js"
import { checkProfile, loadInspectorConfig, parseTagFilters } from "./config.js"

// the executable has no repository around it: `models/` and `data/snapshots/` are those of the current folder
const projectRoot = isSea() ? process.cwd() : fileURLToPath(new URL("../../../", import.meta.url))
const PROVIDER = "Amazon Web Services"

function defaultConfigPaths(): string[] {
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
    "-p, --cloud-provider-profile <profile>",
    "Profile key of cloudProvidersProfiles.aws",
    "default"
  )
  .option("-f, --config-files-paths <paths>", "Comma-separated config file paths", "")
  .option(
    "-t, --tag <Key=Value...>",
    "Tag filter, replaces the ones of the profile (repeatable)",
    (v, all: string[] = []) => [...all, v]
  )
  .option("-o, --output <file>", "Output file path", "")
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

    const profileName: string = opts.cloudProviderProfile
    const profile = checkProfile(profileName, config.cloudProvidersProfiles?.aws?.[profileName])
    if (opts.tag?.length) profile.filters = { tags: parseTagFilters(opts.tag) }

    const name = opts.name ?? `${config.namePrefix ?? randomUUID()}-${timestamp}`
    const snapshotPath = opts.output || join(projectRoot, "data", "snapshots", `${timestamp}.json`)
    console.log(`Scanning with AWS profile "${profileName}"…`)

    const { result, warnings } = await inspectAws(profile, {
      accountName: profileName,
      log: (m) => console.log(m),
    })

    const snapshot = {
      version: 1,
      name,
      generatedAt: result.generatedAt,
      [PROVIDER]: { [profileName]: { config: profile, result } },
    }
    mkdirSync(dirname(snapshotPath), { recursive: true })
    writeFileSync(snapshotPath, JSON.stringify(snapshot, null, 2) + "\n")

    console.log(
      `\n✓ ${Object.keys(result.resources).length} resource(s) written to ${snapshotPath}`
    )
    if (warnings.length) console.log(`  ${warnings.length} warning(s), see above`)
  })

program.parseAsync().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
