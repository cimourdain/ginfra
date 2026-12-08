/**
 * The Diagram View Configurations and the application configuration, read from the locations set in
 * the environment. Shared by the dev server and the Lambda handler (Node only: never import it from
 * `src/`).
 */
import { accessSync, constants, existsSync } from "node:fs"
import { mkdir, readdir, readFile, rename, writeFile } from "node:fs/promises"
import { dirname, join, resolve } from "node:path"
import { text } from "node:stream/consumers"
import { Logger } from "../../core/src/utils/logger.ts"
import {
  DiagramFiles,
  DiagramFilesError,
  parseDiagramFilesSources,
  type DiagramSourceError,
  type S3Settings,
} from "./diagram-files.ts"

const fileLogger = new Logger("server/viewer-files")

const DEFAULT_CONFIG_LOCATION = "data/viewer/config"
const DEFAULT_VIEW_CONFIGS_LOCATION = "data/viewer/diagram-view-configs"
const DEFAULT_PROCESSED_LOCATION = "data/viewer/processed"

/** Name of a saved result: its kind, the snapshot hash and the hash of what else it depends on. */
const RESULT_NAME = /^(snapshot|diagram)-[0-9a-f]{64}-[0-9a-f]{64}\.json$/

const SETTINGS_FILE = "settings.json"
/** The known keys of `settings.json` and the type of their values. */
const SETTINGS_TYPES = {
  appTheme: "string",
  diagramTheme: "string",
  defaultDiagramViewConfig: "string",
  defaultSnapshot: "string",
  linksOnClick: "boolean",
  showDefinitionOnClick: "boolean",
  snapshotViewConfigs: "list of { snapshot, viewConfig }",
} as const

/** The content of `settings.json`. */
export type StoredSettings = {
  -readonly [K in keyof typeof SETTINGS_TYPES]?: (typeof SETTINGS_TYPES)[K] extends "string"
    ? string
    : (typeof SETTINGS_TYPES)[K] extends "boolean"
      ? boolean
      : { snapshot: string; viewConfig: string }[]
}

const isRecordList = (value: unknown) =>
  Array.isArray(value) &&
  value.every(
    (r: unknown) =>
      typeof r === "object" &&
      r !== null &&
      Object.keys(r).sort().join() === "snapshot,viewConfig" &&
      Object.values(r).every((v) => typeof v === "string" && v !== "")
  )

/** Whether a value has the type of the known setting. */
const isSetting = (key: string, value: unknown) =>
  key === "snapshotViewConfigs"
    ? isRecordList(value)
    : typeof value === (SETTINGS_TYPES as Record<string, string>)[key]

/** A Diagram View Configuration as listed to the application. */
export interface DiagramViewConfigSummary {
  /** Location holding it, as configured. */
  readonly source: string
  readonly file: string
  readonly name: string
  readonly description: string
  /** False when its location is read-only. */
  readonly writable: boolean
}

/** The configurations of all the locations, and the errors of those which could not be read. */
export interface DiagramViewConfigListing {
  readonly files: readonly DiagramViewConfigSummary[]
  readonly errors: readonly DiagramSourceError[]
}

/** Whether files can be written in a folder, or in the closest existing one when it is missing. */
function canWrite(folder: string): boolean {
  if (!existsSync(folder) && dirname(folder) !== folder) return canWrite(dirname(folder))
  try {
    accessSync(folder, constants.W_OK)
    return true
  } catch {
    return false
  }
}

/** A local folder or `s3://` prefix holding files of the viewer. */
class Location {
  readonly #files: DiagramFiles
  /** As configured. */
  readonly value: string
  /** The folder, when local; undefined for a URL. */
  readonly folder: string | undefined
  readonly #optional: boolean
  readonly #readOnly: boolean

  /**
   * @param value - Location as configured.
   * @param optional - Whether a missing local folder just holds nothing.
   * @param readOnly - Whether nothing may be written, whatever the location.
   */
  constructor(value: string, optional: boolean, root: string, s3: S3Settings, readOnly: boolean) {
    this.#readOnly = readOnly
    this.value = value
    this.#optional = optional
    this.folder = value.includes("://") ? undefined : resolve(root, value)
    this.#files = new DiagramFiles([value], root, s3)
  }

  /** The folder files can be written to; undefined when the location is read-only. */
  get writableFolder(): string | undefined {
    if (this.#readOnly || this.folder === undefined) return undefined
    return canWrite(this.folder) ? this.folder : undefined
  }

  get #absent(): boolean {
    return this.#optional && this.folder !== undefined && !existsSync(this.folder)
  }

  /** @returns The `.json` file names, sorted. */
  async list(): Promise<string[]> {
    if (this.#absent) return []
    const { files, errors } = await this.#files.list()
    if (errors.length) throw new DiagramFilesError("unreachable", errors[0].error)
    return files.map((f) => f.name).sort()
  }

  /** @returns The content of a file, undefined when there is no such file. */
  async read(name: string): Promise<string | undefined> {
    if (this.#absent) return undefined
    try {
      return await text(await this.#files.open(this.value, name))
    } catch (err) {
      if (err instanceof DiagramFilesError && err.kind === "not-found") return undefined
      throw err
    }
  }

  /**
   * @returns The paths (or URLs) of the `viewer-config.*` files, sorted. A URL location only gives its
   *   `.json` ones.
   */
  async specFiles(): Promise<string[]> {
    if (this.#absent) return []
    const isSpec = (name: string) => name.startsWith("viewer-config.")
    const folder = this.folder
    if (folder === undefined) {
      const prefix = this.value.endsWith("/") ? this.value : `${this.value}/`
      return (await this.list()).filter(isSpec).map((name) => `${prefix}${name}`)
    }
    return (await readdir(folder))
      .filter(isSpec)
      .sort()
      .map((name) => join(folder, name))
  }
}

/**
 * The Diagram View Configurations of `VIEWER_DIAGRAM_VIEWS_CONFIG_LOCATIONS` and the application
 * configuration of `VIEWER_CONFIG_LOCATION`; also the results saved in
 * `VIEWER_PROCESSED_DIAGRAM_LOCATION`.
 */
export class ViewerFiles {
  readonly #viewConfigs: readonly Location[]
  readonly #config: Location
  readonly #processed: Location

  /**
   * @param env - Environment variables of the server.
   * @param root - Folder the relative local locations are resolved against.
   * @param s3 - AWS settings of the `s3://` locations.
   * @param readOnly - Whether nothing may be written, whatever the locations (Lambda).
   */
  constructor(
    env: Record<string, string | undefined>,
    root: string,
    s3: S3Settings,
    { readOnly = false } = {}
  ) {
    const location = (value: string, optional: boolean) =>
      new Location(value, optional, root, s3, readOnly)
    // only a default folder may be missing: a configured one which is missing is a mistake
    const configured = env.VIEWER_DIAGRAM_VIEWS_CONFIG_LOCATIONS
    this.#viewConfigs = [
      ...new Set(parseDiagramFilesSources(configured, DEFAULT_VIEW_CONFIGS_LOCATION)),
    ].map((value) => location(value, !configured?.trim()))
    const config = env.VIEWER_CONFIG_LOCATION?.trim()
    this.#config = location(config || DEFAULT_CONFIG_LOCATION, !config)
    // a missing folder is created when the first result is saved
    const processed = env.VIEWER_PROCESSED_DIAGRAM_LOCATION?.trim()
    this.#processed = location(processed || DEFAULT_PROCESSED_LOCATION, true)
  }

  /** Location of the application configuration, as configured. */
  get configLocation(): string {
    return this.#config.value
  }

  /** Folder of the application configuration; undefined when it is not local. */
  get configFolder(): string | undefined {
    return this.#config.folder
  }

  /** Locations of the Diagram View Configurations, as configured. */
  get diagramViewConfigLocations(): readonly string[] {
    return this.#viewConfigs.map((location) => location.value)
  }

  /** Whether `settings.json` can be written. */
  get configWritable(): boolean {
    return this.#config.writableFolder !== undefined
  }

  /** Locations where Diagram View Configurations can be written, as configured. */
  get writableDiagramViewConfigLocations(): readonly string[] {
    return this.#viewConfigs.filter((l) => l.writableFolder !== undefined).map((l) => l.value)
  }

  /**
   * @param source - Location, as configured; by default the first writable one.
   * @returns The folder it can be written to; undefined when it is read-only or not configured.
   */
  writableFolder(source?: string): string | undefined {
    return this.#viewConfigs.find((l) =>
      source === undefined ? l.writableFolder !== undefined : l.value === source
    )?.writableFolder
  }

  /** @returns What `/locations.json` tells about the locations of the viewer. */
  locations() {
    return {
      config: this.configLocation,
      configWritable: this.configWritable,
      diagramViewConfigs: this.diagramViewConfigLocations,
      writableDiagramViewConfigs: this.writableDiagramViewConfigLocations,
      processed: this.#processed.value,
    }
  }

  /**
   * Lists every location; the failure of one does not hide the configurations of the others.
   *
   * @returns The configurations in the order of their locations, then of their file names.
   */
  async listDiagramViewConfigs(): Promise<DiagramViewConfigListing> {
    const errors: DiagramSourceError[] = []
    const perLocation = await Promise.all(
      this.#viewConfigs.map(async (location) => {
        try {
          return await this.#summaries(location)
        } catch (err) {
          fileLogger.warn("Location not listed", { location: location.value, err })
          const error = err instanceof Error ? err.message : String(err)
          errors.push({ source: location.value, error })
          return []
        }
      })
    )
    return { files: perLocation.flat(), errors }
  }

  async #summaries(location: Location): Promise<DiagramViewConfigSummary[]> {
    // it may also be the location of the application configuration
    const files = (await location.list()).filter((f) => f !== SETTINGS_FILE)
    return Promise.all(
      files.map(async (file) => {
        const content = JSON.parse((await location.read(file)) ?? "{}") as {
          name?: string
          description?: string
        }
        return {
          source: location.value,
          file,
          name: content.name ?? file,
          description: content.description ?? "",
          writable: location.writableFolder !== undefined,
        }
      })
    )
  }

  /**
   * @param source - Location holding the file; by default the first one.
   * @returns The JSON of a configuration, undefined when it is not one of those listed.
   * @throws {DiagramFilesError} `forbidden-source` when the location is not configured.
   */
  async readDiagramViewConfig(file: string, source?: string): Promise<string | undefined> {
    const location =
      source === undefined
        ? this.#viewConfigs[0]
        : this.#viewConfigs.find((l) => l.value === source)
    if (!location) {
      throw new DiagramFilesError("forbidden-source", `Source "${source}" is not configured`)
    }
    return (await location.list()).includes(file) ? location.read(file) : undefined
  }

  /** @returns A saved result, undefined when there is none of that name. */
  async readResult(name: string): Promise<string | undefined> {
    return RESULT_NAME.test(name) ? this.#processed.read(name) : undefined
  }

  /** Whether results can be saved. */
  get resultsWritable(): boolean {
    return this.#processed.writableFolder !== undefined
  }

  /**
   * Saves a result. The location must be writable (see `resultsWritable`).
   *
   * @throws When the name is not the one of a result.
   */
  async saveResult(name: string, content: Buffer): Promise<void> {
    const folder = this.#processed.writableFolder
    if (folder === undefined) throw new Error("The processed diagrams location is read-only")
    if (!RESULT_NAME.test(name)) throw new Error("Invalid result name")
    await mkdir(folder, { recursive: true })
    // written aside then renamed: a result is never read half written
    const partial = join(folder, `${name}.${process.pid}.partial`)
    await writeFile(partial, content)
    await rename(partial, join(folder, name))
  }

  /** @returns The `viewer-config.*` files of the user, merged on top of the built-in configuration. */
  specFiles(): Promise<string[]> {
    return this.#config.specFiles()
  }

  /**
   * Updates `settings.json`: the keys of the patch are set, or removed when `null`; the others are
   * kept. The configuration location must be writable (see `configWritable`).
   *
   * @throws When the patch has an unknown key or a value of the wrong type, or the file is not JSON.
   */
  async saveSettings(patch: unknown): Promise<void> {
    const folder = this.#config.writableFolder
    if (folder === undefined) throw new Error("The application configuration is read-only")
    if (typeof patch !== "object" || patch === null || Array.isArray(patch)) {
      throw new Error("The settings must be a mapping")
    }
    const types: Record<string, string> = SETTINGS_TYPES
    for (const [key, value] of Object.entries(patch)) {
      if (!Object.hasOwn(types, key)) throw new Error(`Unknown setting "${key}"`)
      const valid = isSetting(key, value)
      if (value !== null && !valid) {
        throw new Error(`Setting "${key}" must be a ${types[key]}`)
      }
    }
    const path = join(folder, SETTINGS_FILE)
    const current = existsSync(path) ? JSON.parse(await readFile(path, "utf-8")) : {}
    const next = Object.fromEntries(
      Object.entries({ ...current, ...patch }).filter(([, value]) => value !== null)
    )
    await mkdir(folder, { recursive: true })
    await writeFile(path, JSON.stringify(next, null, 2) + "\n")
    fileLogger.debug("Saved the settings", { path })
  }

  /** @returns The known keys of `settings.json`; none when there is no such file. */
  async settings(): Promise<StoredSettings> {
    const content = await this.#config.read(SETTINGS_FILE)
    if (content === undefined) return {}
    const saved = JSON.parse(content) as Record<string, unknown> | null
    const settings: StoredSettings = Object.fromEntries(
      Object.keys(SETTINGS_TYPES)
        .filter((key) => isSetting(key, saved?.[key]))
        .map((key) => [key, saved?.[key]])
    )
    fileLogger.debug("Read the settings", { settings })
    return settings
  }
}
