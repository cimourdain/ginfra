import { reactive, watch } from "vue"
import { Logger } from "@ginfra/core"
import { DEFAULT_DIAGRAM_THEME, diagramThemes, initTheme } from "../theme"
import { emptyOptions, type Interactivity } from "./options"

const fileLogger = new Logger("lib/settings")

/**
 * Application settings: the user's choices, kept in the browser (localStorage), over the defaults of
 * the deployment (`/settings.json`). The application theme is handled by `theme/index.ts` (it has
 * to be applied before the first render).
 */
export interface AppSettings {
  /** Diagram theme used when the diagram configuration sets none (or an unknown one). */
  diagramTheme: string
  /**
   * Diagram View Configuration applied when a snapshot is opened (`<location>/<file>`, or just the
   * file name); null = none.
   */
  defaultDiagramViewConfig: string | null
  /**
   * Snapshot drawn when the application is opened (`<location>/<file>`, or just the file name);
   * null = the latest one.
   */
  defaultSnapshot: string | null
  /** Default values of the "Interactivity" options of a diagram. */
  linksOnClick: boolean
  showDefinitionOnClick: boolean
}

const STORAGE_KEY = "ginfra.settings"
/** Key used before the application was renamed. */
const FORMER_STORAGE_KEY = "aws-infra-diagram.settings"

const isDiagramTheme = (id: unknown): id is string => diagramThemes.some((t) => t.id === id)

/** Copies the valid values of stored settings; the others are left absent. */
function copyValid(saved: Partial<AppSettings>, into: Partial<AppSettings>) {
  if (isDiagramTheme(saved.diagramTheme)) into.diagramTheme = saved.diagramTheme
  for (const key of ["defaultDiagramViewConfig", "defaultSnapshot"] as const) {
    const value = saved[key]
    if (typeof value === "string" || value === null) into[key] = value
  }
  for (const key of ["linksOnClick", "showDefinitionOnClick"] as const) {
    const value = saved[key]
    if (typeof value === "boolean") into[key] = value
  }
}

/** What the user chose; a setting never chosen is absent. */
function load(): Partial<AppSettings> {
  const chosen: Partial<AppSettings> = {}
  try {
    const saved = JSON.parse(
      localStorage.getItem(STORAGE_KEY) ?? localStorage.getItem(FORMER_STORAGE_KEY) ?? "{}"
    ) as Partial<AppSettings>
    copyValid(saved, chosen)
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
  get defaultDiagramViewConfig() {
    // null is a choice: no default configuration, whatever the deployment sets
    return chosen.defaultDiagramViewConfig !== undefined
      ? chosen.defaultDiagramViewConfig
      : (deployment.defaultDiagramViewConfig ?? null)
  },
  set defaultDiagramViewConfig(ref) {
    chosen.defaultDiagramViewConfig = ref
  },
  get defaultSnapshot() {
    return chosen.defaultSnapshot !== undefined
      ? chosen.defaultSnapshot
      : (deployment.defaultSnapshot ?? null)
  },
  set defaultSnapshot(ref) {
    chosen.defaultSnapshot = ref
  },
  get linksOnClick() {
    return chosen.linksOnClick ?? deployment.linksOnClick ?? emptyOptions().linksOnClick
  },
  set linksOnClick(value) {
    chosen.linksOnClick = value
  },
  get showDefinitionOnClick() {
    return (
      chosen.showDefinitionOnClick ??
      deployment.showDefinitionOnClick ??
      emptyOptions().showDefinitionOnClick
    )
  },
  set showDefinitionOnClick(value) {
    chosen.showDefinitionOnClick = value
  },
}

/** The default "Interactivity" options, to start a diagram with. */
export const defaultInteractivity = (): Interactivity => ({
  linksOnClick: settings.linksOnClick,
  showDefinitionOnClick: settings.showDefinitionOnClick,
})

/** Go back to the default Diagram View Configuration of the deployment. */
export function forgetDefaultDiagramViewConfig() {
  delete chosen.defaultDiagramViewConfig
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
    copyValid(saved, deployment)
    if (saved.appTheme) initTheme(saved.appTheme)
  } catch (err) {
    fileLogger.warn("Could not load the deployment settings", { err })
  }
}

/** Theme to draw with: the configured one when it exists, otherwise the default theme setting. */
export const effectiveDiagramTheme = (configured?: string): string =>
  configured && diagramThemes.some((t) => t.id === configured) ? configured : settings.diagramTheme
