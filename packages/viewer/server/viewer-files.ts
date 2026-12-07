/**
 * The presets and the application settings, read from the locations set in the environment. Shared
 * by the dev server and the Lambda handler (Node only: never import it from `src/`).
 */
import { existsSync } from "node:fs"
import { resolve } from "node:path"
import { text } from "node:stream/consumers"
import { Logger } from "../../core/src/utils/logger.ts"
import { DiagramFiles, DiagramFilesError, type S3Settings } from "./diagram-files.ts"

const fileLogger = new Logger("server/viewer-files")

const SETTINGS_FILE = "settings.json"
const SETTINGS_KEYS = ["appTheme", "diagramTheme", "defaultPreset"] as const

/** The default settings of a deployment; a browser's own choices win over them. */
export type DeploymentSettings = Partial<Record<(typeof SETTINGS_KEYS)[number], string>>

/** A preset as listed to the application. */
export interface PresetSummary {
  readonly file: string
  readonly name: string
  readonly description: string
}

/** A local folder or `s3://` prefix holding files of the viewer. */
class Location {
  readonly #files: DiagramFiles
  readonly #location: string
  /** The folder, when local; undefined for a URL. */
  readonly folder: string | undefined
  readonly #optional: boolean

  constructor(value: string | undefined, fallback: string, root: string, s3: S3Settings) {
    this.#location = value?.trim() || fallback
    // only the default folder may be missing: a configured one which is missing is a mistake
    this.#optional = !value?.trim()
    this.folder = this.#location.includes("://") ? undefined : resolve(root, this.#location)
    this.#files = new DiagramFiles([this.#location], root, s3)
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
      return await text(await this.#files.open(this.#location, name))
    } catch (err) {
      if (err instanceof DiagramFilesError && err.kind === "not-found") return undefined
      throw err
    }
  }
}

/** The presets of `VIEWER_PRESETS_LOCATION` and the settings of `VIEWER_CONFIG_LOCATION`. */
export class ViewerFiles {
  readonly #presets: Location
  readonly #config: Location

  /**
   * @param env - Environment variables of the server.
   * @param root - Folder the relative local locations are resolved against.
   * @param s3 - AWS settings of the `s3://` locations.
   */
  constructor(env: Record<string, string | undefined>, root: string, s3: S3Settings) {
    this.#presets = new Location(env.VIEWER_PRESETS_LOCATION, "presets", root, s3)
    this.#config = new Location(env.VIEWER_CONFIG_LOCATION, "config", root, s3)
  }

  /** Folder the presets can be written to; undefined when they are read-only (`s3://`). */
  get presetsFolder(): string | undefined {
    return this.#presets.folder
  }

  /** @returns The name and description of every preset. */
  async listPresets(): Promise<PresetSummary[]> {
    // both locations may be the same one
    const files = (await this.#presets.list()).filter((f) => f !== SETTINGS_FILE)
    return Promise.all(
      files.map(async (file) => {
        const preset = JSON.parse((await this.#presets.read(file)) ?? "{}") as {
          name?: string
          description?: string
        }
        return { file, name: preset.name ?? file, description: preset.description ?? "" }
      })
    )
  }

  /** @returns The JSON of a preset, undefined when it is not one of the listed presets. */
  async readPreset(file: string): Promise<string | undefined> {
    return (await this.#presets.list()).includes(file) ? this.#presets.read(file) : undefined
  }

  /** @returns The known keys of `settings.json`; none when there is no such file. */
  async settings(): Promise<DeploymentSettings> {
    const content = await this.#config.read(SETTINGS_FILE)
    if (content === undefined) return {}
    const saved = JSON.parse(content) as Record<string, unknown> | null
    const settings: DeploymentSettings = {}
    for (const key of SETTINGS_KEYS) {
      const value = saved?.[key]
      if (typeof value === "string") settings[key] = value
    }
    fileLogger.debug("Read the settings", { settings })
    return settings
  }
}
