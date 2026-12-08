/**
 * The Diagram View Configurations and the application configuration, read from the locations set in
 * the environment. Shared by the dev server and the Lambda handler (Node only: never import it from
 * `src/`).
 */
import { existsSync } from "node:fs"
import { readdir } from "node:fs/promises"
import { join, resolve } from "node:path"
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

const SETTINGS_FILE = "settings.json"
/** The known keys of `settings.json` and the type of their values. */
const SETTINGS_TYPES = {
  appTheme: "string",
  diagramTheme: "string",
  defaultDiagramViewConfig: "string",
  defaultSnapshot: "string",
  linksOnClick: "boolean",
  showDefinitionOnClick: "boolean",
} as const

/** The default settings of a deployment; a browser's own choices win over them. */
export type DeploymentSettings = {
  -readonly [K in keyof typeof SETTINGS_TYPES]?: (typeof SETTINGS_TYPES)[K] extends "string"
    ? string
    : boolean
}

/** A Diagram View Configuration as listed to the application. */
export interface DiagramViewConfigSummary {
  /** Location holding it, as configured. */
  readonly source: string
  readonly file: string
  readonly name: string
  readonly description: string
  /** False when its location is read-only (`s3://`). */
  readonly writable: boolean
}

/** The configurations of all the locations, and the errors of those which could not be read. */
export interface DiagramViewConfigListing {
  readonly files: readonly DiagramViewConfigSummary[]
  readonly errors: readonly DiagramSourceError[]
}

/** A local folder or `s3://` prefix holding files of the viewer. */
class Location {
  readonly #files: DiagramFiles
  /** As configured. */
  readonly value: string
  /** The folder, when local; undefined for a URL. */
  readonly folder: string | undefined
  readonly #optional: boolean

  /**
   * @param value - Location as configured.
   * @param optional - Whether a missing local folder just holds nothing.
   */
  constructor(value: string, optional: boolean, root: string, s3: S3Settings) {
    this.value = value
    this.#optional = optional
    this.folder = value.includes("://") ? undefined : resolve(root, value)
    this.#files = new DiagramFiles([value], root, s3)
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
 * configuration of `VIEWER_CONFIG_LOCATION`.
 */
export class ViewerFiles {
  readonly #viewConfigs: readonly Location[]
  readonly #config: Location

  /**
   * @param env - Environment variables of the server.
   * @param root - Folder the relative local locations are resolved against.
   * @param s3 - AWS settings of the `s3://` locations.
   */
  constructor(env: Record<string, string | undefined>, root: string, s3: S3Settings) {
    // only a default folder may be missing: a configured one which is missing is a mistake
    const configured = env.VIEWER_DIAGRAM_VIEWS_CONFIG_LOCATIONS
    this.#viewConfigs = [
      ...new Set(parseDiagramFilesSources(configured, DEFAULT_VIEW_CONFIGS_LOCATION)),
    ].map((value) => new Location(value, !configured?.trim(), root, s3))
    const config = env.VIEWER_CONFIG_LOCATION?.trim()
    this.#config = new Location(config || DEFAULT_CONFIG_LOCATION, !config, root, s3)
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

  /**
   * @param source - Location, as configured; by default the first local one.
   * @returns The folder it can be written to; undefined when it is read-only or not configured.
   */
  writableFolder(source?: string): string | undefined {
    return this.#viewConfigs.find((l) =>
      source === undefined ? l.folder !== undefined : l.value === source
    )?.folder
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
          writable: location.folder !== undefined,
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

  /** @returns The `viewer-config.*` files of the user, merged on top of the built-in configuration. */
  specFiles(): Promise<string[]> {
    return this.#config.specFiles()
  }

  /** @returns The known keys of `settings.json`; none when there is no such file. */
  async settings(): Promise<DeploymentSettings> {
    const content = await this.#config.read(SETTINGS_FILE)
    if (content === undefined) return {}
    const saved = JSON.parse(content) as Record<string, unknown> | null
    const settings: DeploymentSettings = Object.fromEntries(
      Object.entries(SETTINGS_TYPES)
        .filter(([key, type]) => typeof saved?.[key] === type)
        .map(([key]) => [key, saved?.[key]])
    )
    fileLogger.debug("Read the settings", { settings })
    return settings
  }
}
