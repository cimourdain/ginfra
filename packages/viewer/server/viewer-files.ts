/**
 * The Diagram Configurations and the application settings, read from the locations set in
 * the environment. Shared by the dev server and the Lambda handler (Node only: never import it from
 * `src/`).
 */
import { accessSync, constants, existsSync, mkdirSync, writeFileSync } from "node:fs"
import { mkdir, rename, writeFile } from "node:fs/promises"
import { dirname, isAbsolute, join, relative, resolve } from "node:path"
import { text } from "node:stream/consumers"
import { resolveExtends } from "../../core/src/config-loader.ts"
import { Logger } from "../../core/src/utils/logger.ts"
import { FileAccess, isUrl, leafFiles } from "./config-files.ts"
import {
  DiagramFiles,
  DiagramFilesError,
  parseDiagramFilesSources,
  type DiagramSourceError,
  type S3Settings,
} from "./diagram-files.ts"

const fileLogger = new Logger("server/viewer-files")

const DEFAULT_APP_SETTINGS_FOLDER = "data/viewer/app-settings"
const DEFAULT_ENGINE_SPEC_LOCATION = "data/viewer/diagram-engine-spec"
const DEFAULT_DIAGRAM_CONFIGURATIONS_LOCATION = "data/viewer/diagram-configurations"
const DEFAULT_PROCESSED_LOCATION = "data/viewer/processed"

/** Name of a saved result: its kind, the snapshot hash and the hash of what else it depends on. */
const RESULT_NAME = /^(snapshot|diagram)-[0-9a-f]{64}-[0-9a-f]{64}\.json$/

/** The settings file created when there is none. */
const SETTINGS_FILE = "settings.json"
/** The settings of the application, which every settings file extends. */
const DEFAULT_SETTINGS_FILE = "models/defaults/viewer-app-settings.defaults.json"
/** The known keys of `settings.json` and the type of their values. */
const SETTINGS_TYPES = {
  appTheme: "string",
  diagramTheme: "string",
  defaultDiagramConfiguration: "string",
  defaultSnapshot: "string",
  linksOnClick: "boolean",
  showDefinitionOnClick: "boolean",
  snapshotDiagramConfigurations: "list of { snapshot, diagramConfiguration }",
} as const

/** The content of `settings.json`. */
export type StoredSettings = {
  -readonly [K in keyof typeof SETTINGS_TYPES]?: (typeof SETTINGS_TYPES)[K] extends "string"
    ? string
    : (typeof SETTINGS_TYPES)[K] extends "boolean"
      ? boolean
      : { snapshot: string; diagramConfiguration: string }[]
}

const isRecordList = (value: unknown) =>
  Array.isArray(value) &&
  value.every(
    (r: unknown) =>
      typeof r === "object" &&
      r !== null &&
      Object.keys(r).sort().join() === "diagramConfiguration,snapshot" &&
      Object.values(r).every((v) => typeof v === "string" && v !== "")
  )

/** Whether a value has the type of the known setting. */
const isSetting = (key: string, value: unknown) =>
  key === "snapshotDiagramConfigurations"
    ? isRecordList(value)
    : typeof value === (SETTINGS_TYPES as Record<string, string>)[key]

/** A Diagram Configuration as listed to the application. */
export interface DiagramConfigurationSummary {
  /** Location holding it, as configured. */
  readonly source: string
  readonly file: string
  readonly name: string
  readonly description: string
  /** False when its location is read-only. */
  readonly writable: boolean
}

/** The configurations of all the locations, and the errors of those which could not be read. */
export interface DiagramConfigurationListing {
  readonly files: readonly DiagramConfigurationSummary[]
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

  /** @returns The path (or URL) of a file of the location. */
  pathOf(name: string): string {
    if (this.folder !== undefined) return join(this.folder, name)
    return `${this.value.endsWith("/") ? this.value : `${this.value}/`}${name}`
  }

  /**
   * @returns The path (or URL) of the diagram engine spec file of the location: in a local folder the
   *   one which no other extends; for a URL the only `.json` file. Undefined when there is none.
   * @throws When a local folder holds several files nothing links, or only files extending each other.
   */
  async pickSpec(): Promise<string | undefined> {
    if (this.#absent) return undefined
    if (this.folder !== undefined) {
      const { files, leaves } = leafFiles(this.folder, /\.(json|ya?ml)$/)
      if (!files.length) return undefined
      if (leaves.length !== 1) {
        throw new Error(
          `The diagram engine spec cannot be resolved: ${this.folder} holds ${leaves.length ? `several files none extends (${leaves.join(", ")})` : "files extending each other"}. ` +
            "Keep one file extending the others, or set VIEWER_DIAGRAM_ENGINE_SPEC_LOCATION"
        )
      }
      return join(this.folder, leaves[0])
    }
    const names = await this.list()
    if (names.length !== 1) return undefined
    return `${this.value.endsWith("/") ? this.value : `${this.value}/`}${names[0]}`
  }
}

/**
 * The Diagram Configurations of `VIEWER_DIAGRAM_CONFIGURATIONS_LOCATIONS` and the application
 * settings of `VIEWER_APP_SETTINGS_FILEPATH`; also the results saved in
 * `VIEWER_PROCESSED_DIAGRAM_LOCATION`.
 */
export class ViewerFiles {
  readonly #diagramConfigurations: readonly Location[]
  readonly #settingsFilepath: string | undefined
  readonly #readOnly: boolean
  readonly #access: FileAccess
  #loggedSettingsFile: string | undefined
  readonly #engineSpec: Location
  readonly #processed: Location
  readonly #root: string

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
    this.#root = root
    this.#readOnly = readOnly
    this.#access = new FileAccess(s3)
    const location = (value: string, optional: boolean) =>
      new Location(value, optional, root, s3, readOnly)
    // only a default folder may be missing: a configured one which is missing is a mistake
    const configured = env.VIEWER_DIAGRAM_CONFIGURATIONS_LOCATIONS
    this.#diagramConfigurations = [
      ...new Set(parseDiagramFilesSources(configured, DEFAULT_DIAGRAM_CONFIGURATIONS_LOCATION)),
    ].map((value) => location(value, !configured?.trim()))
    this.#settingsFilepath = env.VIEWER_APP_SETTINGS_FILEPATH?.trim() || undefined
    const engineSpec = env.VIEWER_DIAGRAM_ENGINE_SPEC_LOCATION?.trim()
    this.#engineSpec = location(engineSpec || DEFAULT_ENGINE_SPEC_LOCATION, !engineSpec)
    // a missing folder is created when the first result is saved
    const processed = env.VIEWER_PROCESSED_DIAGRAM_LOCATION?.trim()
    this.#processed = location(processed || DEFAULT_PROCESSED_LOCATION, true)
  }

  /**
   * The file holding the settings of the application: `VIEWER_APP_SETTINGS_FILEPATH`, else the file of
   * `data/viewer/app-settings` which no other extends (an information message tells which), else a
   * `settings.json` created there, extending the defaults.
   *
   * @returns The path (or `s3://` URI); undefined when none can be created (read-only).
   * @throws When the folder holds several files none extends.
   */
  #settingsFile(): string | undefined {
    if (this.#settingsFilepath) {
      const path = this.#settingsFilepath
      return isUrl(path) || isAbsolute(path) ? path : resolve(this.#root, path)
    }
    const folder = resolve(this.#root, DEFAULT_APP_SETTINGS_FOLDER)
    const { files, leaves } = leafFiles(folder, /\.json$/)
    if (leaves.length === 1) {
      const path = join(folder, leaves[0])
      if (this.#loggedSettingsFile !== path) {
        this.#loggedSettingsFile = path
        fileLogger.info(`VIEWER_APP_SETTINGS_FILEPATH is not set: using ${path}`)
      }
      return path
    }
    if (files.length) {
      throw new Error(
        `The viewer application settings cannot be resolved: ${DEFAULT_APP_SETTINGS_FOLDER} holds ` +
          `${leaves.length ? `several files none extends (${leaves.join(", ")})` : "files extending each other"}. ` +
          "Set VIEWER_APP_SETTINGS_FILEPATH to the one to use"
      )
    }
    const path = join(folder, SETTINGS_FILE)
    if (this.#readOnly || !canWrite(folder)) return undefined
    mkdirSync(folder, { recursive: true })
    writeFileSync(path, JSON.stringify(this.#newSettings(path), null, 2) + "\n")
    fileLogger.info(`No viewer application settings: created ${path}, extending the defaults`)
    this.#loggedSettingsFile = path
    return path
  }

  /** @returns The content of a settings file which has none: it extends the defaults. */
  #newSettings(path: string): { extends: string } {
    const defaults = join(this.#root, DEFAULT_SETTINGS_FILE)
    return { extends: isUrl(path) ? defaults : relative(dirname(path), defaults) }
  }

  /** The path of the settings, as configured when it is, else relative to the project. */
  get configLocation(): string {
    try {
      const file = this.#settingsFile()
      if (file === undefined) return ""
      const shown = relative(this.#root, file)
      return isUrl(file) || shown.startsWith("..") ? file : shown
    } catch {
      return ""
    }
  }

  /** Folder of the diagram engine spec of the user; undefined when it is not local. */
  get engineSpecFolder(): string | undefined {
    return this.#engineSpec.folder
  }

  /** Locations of the Diagram Configurations, as configured. */
  get diagramConfigurationLocations(): readonly string[] {
    return this.#diagramConfigurations.map((location) => location.value)
  }

  /** Whether the settings file can be written. */
  get configWritable(): boolean {
    if (this.#readOnly) return false
    try {
      const file = this.#settingsFile()
      if (file === undefined) return false
      return isUrl(file) ? file.startsWith("s3://") : canWrite(dirname(file))
    } catch {
      return false
    }
  }

  /** Locations where Diagram Configurations can be written, as configured. */
  get writableDiagramConfigurationLocations(): readonly string[] {
    return this.#diagramConfigurations
      .filter((l) => l.writableFolder !== undefined)
      .map((l) => l.value)
  }

  /**
   * @param source - Location, as configured; by default the first writable one.
   * @returns The folder it can be written to; undefined when it is read-only or not configured.
   */
  writableFolder(source?: string): string | undefined {
    return this.#diagramConfigurations.find((l) =>
      source === undefined ? l.writableFolder !== undefined : l.value === source
    )?.writableFolder
  }

  /** @returns What `/locations.json` tells about the locations of the viewer. */
  locations() {
    return {
      config: this.configLocation,
      configWritable: this.configWritable,
      diagramConfigurations: this.diagramConfigurationLocations,
      writableDiagramConfigurations: this.writableDiagramConfigurationLocations,
      diagramEngineSpec: this.#engineSpec.value,
      processed: this.#processed.value,
    }
  }

  /**
   * Lists every location; the failure of one does not hide the configurations of the others.
   *
   * @returns The configurations in the order of their locations, then of their file names.
   */
  async listDiagramConfigurations(): Promise<DiagramConfigurationListing> {
    const errors: DiagramSourceError[] = []
    const perLocation = await Promise.all(
      this.#diagramConfigurations.map(async (location) => {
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

  async #summaries(location: Location): Promise<DiagramConfigurationSummary[]> {
    const files = await location.list()
    return Promise.all(
      files.map(async (file) => {
        const content = JSON.parse((await this.#readConfiguration(location, file)) ?? "{}") as {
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
  async readDiagramConfiguration(file: string, source?: string): Promise<string | undefined> {
    const location =
      source === undefined
        ? this.#diagramConfigurations[0]
        : this.#diagramConfigurations.find((l) => l.value === source)
    if (!location) {
      throw new DiagramFilesError("forbidden-source", `Source "${source}" is not configured`)
    }
    return (await location.list()).includes(file)
      ? this.#readConfiguration(location, file)
      : undefined
  }

  /** @returns The JSON of a file, with the files it extends when it has an `extends`. */
  async #readConfiguration(location: Location, file: string): Promise<string | undefined> {
    const content = await location.read(file)
    if (content === undefined || !/"extends"\s*:/.test(content)) return content
    return JSON.stringify(await this.#resolved(location.pathOf(file)))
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

  /**
   * @returns The file of the diagram engine spec, which extends the built-in one: the file of
   *   `VIEWER_DIAGRAM_ENGINE_SPEC_LOCATION` which no other extends; undefined when it holds none.
   * @throws When the location holds several files none extends.
   */
  specFile(): Promise<string | undefined> {
    return this.#engineSpec.pickSpec()
  }

  /**
   * Updates the settings file: the keys of the patch are set, or removed when `null`; the others are
   * kept, and so is its `extends`. The file is created, extending the defaults, when it does not
   * exist.
   *
   * @throws When the patch has an unknown key or a value of the wrong type, or the file cannot be
   *   written or is not JSON.
   */
  async saveSettings(patch: unknown): Promise<void> {
    if (!this.configWritable) throw new Error("The application settings are read-only")
    const path = this.#settingsFile()
    if (path === undefined) throw new Error("The application settings are read-only")
    if (typeof patch !== "object" || patch === null || Array.isArray(patch)) {
      throw new Error("The settings must be a mapping")
    }
    if (!path.endsWith(".json")) throw new Error(`The settings file "${path}" must be a .json file`)
    const types: Record<string, string> = SETTINGS_TYPES
    for (const [key, value] of Object.entries(patch)) {
      if (!Object.hasOwn(types, key)) throw new Error(`Unknown setting "${key}"`)
      const valid = isSetting(key, value)
      if (value !== null && !valid) {
        throw new Error(`Setting "${key}" must be a ${types[key]}`)
      }
    }
    const exists = await this.#access.exists(path)
    const current = exists ? JSON.parse(await this.#access.read(path)) : this.#newSettings(path)
    const next = Object.fromEntries(
      Object.entries({ ...current, ...patch }).filter(([, value]) => value !== null)
    )
    const content = JSON.stringify(next, null, 2) + "\n"
    if (isUrl(path)) {
      await this.#access.writeS3(path, content)
    } else {
      await mkdir(dirname(path), { recursive: true })
      await writeFile(path, content)
    }
    fileLogger.debug("Saved the settings", { path })
  }

  /** @returns The known keys of resolved settings, with a value of the right type or `null`. */
  static #known(saved: Record<string, unknown>): StoredSettings {
    const record = saved
    return Object.fromEntries(
      Object.keys(SETTINGS_TYPES)
        .filter((key) => isSetting(key, record?.[key]) || record?.[key] === null)
        .map((key) => [key, record?.[key]])
    )
  }

  /**
   * @returns The settings of the application: the known keys of the settings file, with the files it
   *   extends (the defaults of `models/defaults`, first).
   */
  async settings(): Promise<StoredSettings> {
    const file = this.#settingsFile()
    // a settings file which does not exist yet is the defaults
    const path =
      file !== undefined && (await this.#access.exists(file))
        ? file
        : join(this.#root, DEFAULT_SETTINGS_FILE)
    const settings = existsSync(path) || isUrl(path) ? await this.#resolved(path) : {}
    fileLogger.debug("Read the settings", { path, settings })
    return ViewerFiles.#known(settings)
  }

  /** @returns The content of a file and the files it extends, without its `extends`. */
  #resolved(path: string): Promise<Record<string, unknown>> {
    return resolveExtends(path, this.#access.read)
  }
}
