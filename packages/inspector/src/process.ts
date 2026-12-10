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
  leafFiles,
  type InfraSnapshot,
} from "@ginfra/core"

const DEFAULT_ENGINE_SPEC_LOCATION = "data/viewer/diagram-engine-spec"
const DEFAULT_PROCESSED_LOCATION = "data/viewer/processed"

const isUrl = (path: string) => /^[a-z][a-z0-9+.-]*:\/\//i.test(path)

/** The files of the built-in diagram engine spec. */
const diagramEngineSpecFiles = (folder: string): string[] =>
  existsSync(folder)
    ? readdirSync(folder)
        .filter((f) => f.startsWith("viewer-diagram-engine-spec."))
        .sort()
        .map((f) => join(folder, f))
    : []

/**
 * The diagram engine spec file of the user, as the viewer picks it: the one of the folder which no
 * other extends. It extends the built-in one.
 *
 * @returns The file; none when the folder holds none.
 * @throws When the folder holds several files none extends.
 */
function userDiagramEngineSpecFile(folder: string): string[] {
  const { files, leaves } = leafFiles(folder, /\.(json|ya?ml)$/)
  if (!files.length) return []
  if (leaves.length !== 1) {
    throw new Error(
      `The diagram engine spec cannot be resolved: "${folder}" holds ` +
        `${leaves.length ? `several files none extends (${leaves.join(", ")})` : "files extending each other"}`
    )
  }
  return [join(folder, leaves[0])]
}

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

  const defaults = diagramEngineSpecFiles(join(root, "models", "defaults"))
  if (!defaults.length) {
    throw new Error(`No viewer configuration in "${join(root, "models", "defaults")}"`)
  }
  const configLocation =
    env.VIEWER_DIAGRAM_ENGINE_SPEC_LOCATION?.trim() || DEFAULT_ENGINE_SPEC_LOCATION
  if (isUrl(configLocation)) {
    log(
      `Warning: the diagram engine spec file of "${configLocation}" is not read. If they change the link ` +
        "rules, the viewer will not use this result."
    )
  }
  const overrides = (env.VIEWER_SPECS_OVERRIDES ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .map((p) => (isUrl(p) || isAbsolute(p) ? p : resolve(overridesBase, p)))
  // the file of the folder extends the built-in configuration: this one alone when there is none
  const userFile = isUrl(configLocation)
    ? []
    : userDiagramEngineSpecFile(resolve(root, configLocation))
  const spec = await resolveConfig(
    pathToFileURL(join(root, "models", "viewer-diagram-engine-spec.schema.json")),
    [...(userFile.length ? userFile : defaults), ...overrides]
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
