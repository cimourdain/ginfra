import { reactive, watch } from "vue"
import { Logger } from "@ginfra/core"
import { DEFAULT_DIAGRAM_THEME, diagramThemes, initTheme } from "../theme"

const fileLogger = new Logger("lib/settings")

/**
 * Application settings: the user's choices, kept in the browser (localStorage), over the defaults of
 * the deployment (`/settings.json`). The application theme is handled by `theme/index.ts` (it has
 * to be applied before the first render).
 */
export interface AppSettings {
  /** Diagram theme used when the diagram configuration sets none (or an unknown one). */
  diagramTheme: string
  /** File of the preset applied when a snapshot is opened; null = none. */
  defaultPreset: string | null
}

const STORAGE_KEY = "ginfra.settings"
/** Key used before the application was renamed. */
const FORMER_STORAGE_KEY = "aws-infra-diagram.settings"

const isDiagramTheme = (id: unknown): id is string => diagramThemes.some((t) => t.id === id)

/** What the user chose; a setting never chosen is absent. */
function load(): Partial<AppSettings> {
  const chosen: Partial<AppSettings> = {}
  try {
    const saved = JSON.parse(
      localStorage.getItem(STORAGE_KEY) ?? localStorage.getItem(FORMER_STORAGE_KEY) ?? "{}"
    ) as Partial<AppSettings>
    if (isDiagramTheme(saved.diagramTheme)) chosen.diagramTheme = saved.diagramTheme
    if (typeof saved.defaultPreset === "string" || saved.defaultPreset === null) {
      chosen.defaultPreset = saved.defaultPreset
    }
  } catch {
    /* unreadable settings: use the defaults */
  }
  return chosen
}

const chosen = reactive<Partial<AppSettings>>(load())
const deployment = reactive<Partial<AppSettings>>({})

export const settings: AppSettings = {
  get diagramTheme() {
    return chosen.diagramTheme ?? deployment.diagramTheme ?? DEFAULT_DIAGRAM_THEME
  },
  set diagramTheme(id) {
    chosen.diagramTheme = id
  },
  get defaultPreset() {
    // null is a choice: no default preset, whatever the deployment sets
    return chosen.defaultPreset !== undefined
      ? chosen.defaultPreset
      : (deployment.defaultPreset ?? null)
  },
  set defaultPreset(file) {
    chosen.defaultPreset = file
  },
}

/** Go back to the default preset of the deployment. */
export function forgetDefaultPreset() {
  delete chosen.defaultPreset
}

watch(chosen, (s) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s))
  } catch {
    /* storage unavailable: settings last for this session only */
  }
})

/** Reads the defaults of the deployment; without them, those of the application apply. */
export async function loadDeploymentSettings() {
  try {
    const res = await fetch("/settings.json", { signal: AbortSignal.timeout(10_000) })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const saved = (await res.json()) as Partial<AppSettings> & { appTheme?: string }
    if (isDiagramTheme(saved.diagramTheme)) deployment.diagramTheme = saved.diagramTheme
    if (typeof saved.defaultPreset === "string") deployment.defaultPreset = saved.defaultPreset
    if (saved.appTheme) initTheme(saved.appTheme)
  } catch (err) {
    fileLogger.warn("Could not load the deployment settings", { err })
  }
}

/** Theme to draw with: the configured one when it exists, otherwise the default theme setting. */
export const effectiveDiagramTheme = (configured?: string): string =>
  configured && diagramThemes.some((t) => t.id === configured) ? configured : settings.diagramTheme
