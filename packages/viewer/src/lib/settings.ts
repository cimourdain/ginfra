import { reactive, ref, watch } from "vue"
import { Logger } from "@ginfra/core"
import { DEFAULT_DIAGRAM_THEME, DEFAULT_THEME, applyTheme, diagramThemes, themes } from "../theme"
import { emptyOptions, type Interactivity } from "./options"
import { snapshotPath } from "./share-link"

const fileLogger = new Logger("lib/settings")

/** The Diagram Configuration a snapshot is opened with. */
export interface SnapshotDiagramConfiguration {
  /** `<location>/<file>`, or just the file name. */
  snapshot: string
  /** `<location>/<file>`, or just the file name. */
  diagramConfiguration: string
}

/**
 * Application settings, saved by the server in `settings.json` (`/settings.json`). When it cannot be
 * written, changes only last until the page is reloaded.
 */
export interface AppSettings {
  /** Theme of the application. */
  appTheme: string
  /** Diagram theme used when the diagram configuration sets none (or an unknown one). */
  diagramTheme: string
  /**
   * Diagram Configuration applied when a snapshot is opened (`<location>/<file>`, or just the
   * file name); null = none.
   */
  defaultDiagramConfiguration: string | null
  /**
   * Snapshot drawn when the application is opened (`<location>/<file>`, or just the file name);
   * null = the latest one.
   */
  defaultSnapshot: string | null
  /** Configurations of given snapshots, which win over `defaultDiagramConfiguration`. */
  snapshotDiagramConfigurations: SnapshotDiagramConfiguration[]
  /** Default values of the "Interactivity" options of a diagram. */
  linksOnClick: boolean
  showDefinitionOnClick: boolean
}

/** Keys under which earlier versions kept the settings in the browser. */
const BROWSER_SETTINGS_KEYS = ["ginfra.settings", "aws-infra-diagram.settings"]
const BROWSER_THEME_KEYS = ["ginfra.theme", "aws-infra-diagram.theme"]

const isTheme = (id: unknown): id is string => themes.some((t) => t.id === id)
const isDiagramTheme = (id: unknown): id is string => diagramThemes.some((t) => t.id === id)

/** Copies the valid values of stored settings; the others are left absent. */
function copyValid(stored: Partial<AppSettings>, into: Partial<AppSettings>) {
  if (isTheme(stored.appTheme)) into.appTheme = stored.appTheme
  if (isDiagramTheme(stored.diagramTheme)) into.diagramTheme = stored.diagramTheme
  for (const key of ["defaultDiagramConfiguration", "defaultSnapshot"] as const) {
    const value = stored[key]
    if (typeof value === "string" || value === null) into[key] = value
  }
  const records: unknown = stored.snapshotDiagramConfigurations
  if (Array.isArray(records)) {
    into.snapshotDiagramConfigurations = (
      records as Partial<SnapshotDiagramConfiguration>[]
    ).filter(
      (r): r is SnapshotDiagramConfiguration =>
        typeof r?.snapshot === "string" && typeof r.diagramConfiguration === "string"
    )
  }
  for (const key of ["linksOnClick", "showDefinitionOnClick"] as const) {
    const value = stored[key]
    if (typeof value === "boolean") into[key] = value
  }
}

/** The choices an earlier version kept in the browser, to be saved in `settings.json`. */
function browserChoices(): Partial<AppSettings> {
  const choices: Partial<AppSettings> = {}
  try {
    const read = (keys: string[]) =>
      keys.map((k) => localStorage.getItem(k)).find((v) => v !== null)
    const stored = JSON.parse(read(BROWSER_SETTINGS_KEYS) ?? "{}") as Partial<AppSettings>
    copyValid({ appTheme: read(BROWSER_THEME_KEYS), ...stored }, choices)
  } catch {
    /* unreadable settings: nothing to take over */
  }
  return choices
}

function forgetBrowserChoices() {
  try {
    for (const key of [...BROWSER_SETTINGS_KEYS, ...BROWSER_THEME_KEYS]) {
      localStorage.removeItem(key)
    }
  } catch {
    /* storage unavailable: there was nothing to forget */
  }
}

/** Choices not (yet) saved in `settings.json`. */
const unsaved = reactive<Partial<AppSettings>>({})
/** Content of `settings.json`. */
const file = reactive<Partial<AppSettings>>({})

/** False when the server cannot write `settings.json`. */
export const settingsWritable = ref(true)
/** Why the last save to `settings.json` failed; null when it succeeded. */
export const saveError = ref<string | null>(null)

/** The value of a setting; `null` is a choice, which wins over the file. */
function get<K extends keyof AppSettings>(key: K, fallback: AppSettings[K]): AppSettings[K] {
  const value = unsaved[key] !== undefined ? unsaved[key] : file[key]
  return (value ?? fallback) as AppSettings[K]
}

export const settings: AppSettings = {
  get appTheme() {
    return get("appTheme", DEFAULT_THEME)
  },
  set appTheme(id) {
    unsaved.appTheme = id
    applyTheme(id)
  },
  get diagramTheme() {
    return get("diagramTheme", DEFAULT_DIAGRAM_THEME)
  },
  set diagramTheme(id) {
    unsaved.diagramTheme = id
  },
  get defaultDiagramConfiguration() {
    return get("defaultDiagramConfiguration", null)
  },
  set defaultDiagramConfiguration(ref) {
    unsaved.defaultDiagramConfiguration = ref
  },
  get defaultSnapshot() {
    return get("defaultSnapshot", null)
  },
  set defaultSnapshot(ref) {
    unsaved.defaultSnapshot = ref
  },
  get snapshotDiagramConfigurations() {
    return get("snapshotDiagramConfigurations", [])
  },
  set snapshotDiagramConfigurations(records) {
    // an empty list is removed from the file
    unsaved.snapshotDiagramConfigurations = records.length
      ? records
      : (null as unknown as SnapshotDiagramConfiguration[])
  },
  get linksOnClick() {
    return get("linksOnClick", emptyOptions().linksOnClick)
  },
  set linksOnClick(value) {
    unsaved.linksOnClick = value
  },
  get showDefinitionOnClick() {
    return get("showDefinitionOnClick", emptyOptions().showDefinitionOnClick)
  },
  set showDefinitionOnClick(value) {
    unsaved.showDefinitionOnClick = value
  },
}

/** Sends the unsaved choices to the server. */
async function save() {
  const sent = { ...unsaved }
  const keys = Object.keys(sent) as (keyof AppSettings)[]
  if (!keys.length || !settingsWritable.value) return
  try {
    const res = await fetch("/settings.json", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(sent),
    })
    if (!res.ok) {
      const { error } = (await res.json().catch(() => ({}))) as { error?: string }
      throw new Error(error ?? `HTTP ${res.status}`)
    }
  } catch (err) {
    fileLogger.warn("Could not save the settings", { err })
    saveError.value = err instanceof Error ? err.message : String(err)
    return
  }
  saveError.value = null
  forgetBrowserChoices()
  for (const key of keys) {
    // changed again meanwhile: the next save sends it
    if (unsaved[key] !== sent[key]) continue
    // `null` removes the key from the file
    if (sent[key] === null) delete file[key]
    else Object.assign(file, { [key]: sent[key] })
    delete unsaved[key]
  }
}

// one save at a time, so that the file ends with the latest choices
let saving = Promise.resolve()
const queueSave = () => (saving = saving.then(save))

watch(unsaved, queueSave)

/**
 * @param snapshot - The snapshot opened; no source for an uploaded file.
 * @returns The Diagram Configuration set for it: a record naming its path wins over one
 *   naming its file only.
 */
export function snapshotDiagramConfiguration(snapshot: { source: string | null; name: string }) {
  const { source, name } = snapshot
  const path = source === null ? undefined : snapshotPath({ source, name })
  const records = settings.snapshotDiagramConfigurations
  const record =
    records.find((r) => r.snapshot === path) ?? records.find((r) => r.snapshot === name)
  return record?.diagramConfiguration
}

/** The default "Interactivity" options, to start a diagram with. */
export const defaultInteractivity = (): Interactivity => ({
  linksOnClick: settings.linksOnClick,
  showDefinitionOnClick: settings.showDefinitionOnClick,
})

/** Whether the server can write `settings.json`; true when it does not tell. */
async function fetchWritable(): Promise<boolean> {
  try {
    const res = await fetch("/locations.json", { signal: AbortSignal.timeout(10_000) })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return ((await res.json()) as { configWritable?: boolean }).configWritable !== false
  } catch (err) {
    fileLogger.warn("Could not know whether the settings can be saved", { err })
    return true
  }
}

/** Reads `settings.json`. Without the file, the defaults of the application apply. */
export async function loadSettings() {
  const [writable] = await Promise.all([
    fetchWritable(),
    (async () => {
      const res = await fetch("/settings.json", { signal: AbortSignal.timeout(10_000) })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      copyValid((await res.json()) as Partial<AppSettings>, file)
    })().catch((err) => fileLogger.warn("Could not load the settings", { err })),
  ])
  settingsWritable.value = writable
  // taken over once: the watcher saves them in the file
  if (writable) Object.assign(unsaved, browserChoices())
  applyTheme(settings.appTheme)
}

/** Theme to draw with: the configured one when it exists, otherwise the default theme setting. */
export const effectiveDiagramTheme = (configured?: string): string =>
  configured && diagramThemes.some((t) => t.id === configured) ? configured : settings.diagramTheme
