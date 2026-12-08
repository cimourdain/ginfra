/**
 * Processes a snapshot file for the viewer, which then opens it without doing it: same code, same
 * configuration, same file name.
 */
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs"
import { isAbsolute, join, resolve } from "node:path"
import { pathToFileURL } from "node:url"
import {
  processedSnapshotName,
  processingVersion,
  processSnapshot,
  resolveConfig,
  sha256,
  type InfraSnapshot,
} from "@ginfra/core"

const DEFAULT_CONFIG_LOCATION = "data/viewer/config"
const DEFAULT_PROCESSED_LOCATION = "data/viewer/processed"

const isUrl = (path: string) => /^[a-z][a-z0-9+.-]*:\/\//i.test(path)

const viewerConfigFiles = (folder: string): string[] =>
  existsSync(folder)
    ? readdirSync(folder)
        .filter((f) => f.startsWith("viewer-config."))
        .sort()
        .map((f) => join(folder, f))
    : []

/**
 * Reads the `.env` files of the project, as the viewer does: the variables already set are kept.
 */
export function loadProjectEnv(root: string): void {
  for (const file of [".env.local", ".env"]) {
    const path = join(root, file)
    if (existsSync(path)) process.loadEnvFile(path)
  }
}

export interface ProcessOptions {
  /** Folder holding `models/` and `data/`. */
  root: string
  /** Folder the relative `VIEWER_SPECS_OVERRIDES` are read from: the one of the viewer. */
  overridesBase: string
  env: NodeJS.ProcessEnv
  log: (message: string) => void
}

/**
 * Writes the processed result of a snapshot file in `VIEWER_PROCESSED_DIAGRAM_LOCATION`, with the
 * viewer configuration the viewer would use with the same environment.
 *
 * @returns The path of the written file.
 * @throws When the file is not an AWS snapshot, or the location is not a local folder.
 */
export async function processSnapshotFile(
  snapshotPath: string,
  { root, overridesBase, env, log }: ProcessOptions
): Promise<string> {
  const location = env.VIEWER_PROCESSED_DIAGRAM_LOCATION?.trim() || DEFAULT_PROCESSED_LOCATION
  if (isUrl(location)) {
    throw new Error(
      `VIEWER_PROCESSED_DIAGRAM_LOCATION must be a local folder to write to it, not "${location}"`
    )
  }

  const defaults = viewerConfigFiles(join(root, "models", "defaults"))
  if (!defaults.length) {
    throw new Error(`No viewer configuration in "${join(root, "models", "defaults")}"`)
  }
  const configLocation = env.VIEWER_CONFIG_LOCATION?.trim() || DEFAULT_CONFIG_LOCATION
  if (isUrl(configLocation)) {
    log(
      `Warning: the viewer-config files of "${configLocation}" are not read. If they change the link ` +
        "rules, the viewer will not use this result."
    )
  }
  const overrides = (env.VIEWER_SPECS_OVERRIDES ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .map((p) => (isUrl(p) || isAbsolute(p) ? p : resolve(overridesBase, p)))
  const spec = await resolveConfig(
    pathToFileURL(join(root, "models", "viewer-config.schema.json")),
    [
      ...defaults,
      ...(isUrl(configLocation) ? [] : viewerConfigFiles(resolve(root, configLocation))),
      ...overrides,
    ]
  )

  // as the browser reads the file: UTF-8, without byte order mark
  const text = readFileSync(snapshotPath, "utf-8").replace(/^﻿/, "")
  const snapshot = JSON.parse(text) as InfraSnapshot
  const name = (await processedSnapshotName(await sha256(text), processingVersion(), spec))!

  const folder = resolve(root, location)
  const output = join(folder, name)
  mkdirSync(folder, { recursive: true })
  // written aside then renamed: the viewer never reads it half written
  const partial = `${output}.${process.pid}.partial`
  writeFileSync(partial, JSON.stringify(processSnapshot(snapshot, spec)))
  renameSync(partial, output)
  return output
}
