import "material-icons/iconfont/material-icons.css"
import "./tokens.css"
import "./theme.css"
import "./diagram.css"

/**
 * Themes are CSS blocks overriding the design tokens of `tokens.css` under
 * `:root[data-theme="<id>"]`. To add one: write its block (or file) and register it here.
 * The default theme is the token set of `:root` itself.
 */
export interface ThemeInfo {
  id: string
  label: string
}

export const DEFAULT_THEME = "nord"
export const themes: ThemeInfo[] = [
  { id: DEFAULT_THEME, label: "Nord" },
  { id: "nord-light", label: "Nord Light" },
]

/**
 * The diagram has its own themes (`diagram.css`, `:root[data-diagram-theme="<id>"]`), chosen
 * independently from the application theme.
 */
export const DEFAULT_DIAGRAM_THEME = "light"
export const diagramThemes: ThemeInfo[] = [
  { id: DEFAULT_DIAGRAM_THEME, label: "Light" },
  { id: "dark", label: "Dark" },
]

export function applyDiagramTheme(id: string) {
  document.documentElement.dataset.diagramTheme = id
}

const STORAGE_KEY = "ginfra.theme"
/** Key used before the application was renamed. */
const FORMER_STORAGE_KEY = "aws-infra-diagram.theme"

const showTheme = (id: string) => {
  document.documentElement.dataset.theme = id
}

/** Switch the active theme (and remember the choice). */
export function applyTheme(id: string) {
  showTheme(id)
  try {
    localStorage.setItem(STORAGE_KEY, id)
  } catch {
    /* storage unavailable: the theme is simply not remembered */
  }
}

/**
 * Override single tokens on top of the active theme (user customisation), e.g.
 * `setThemeTokens({ "--c-accent": "#ebcb8b" })`. Pass `null` to clear a token.
 */
export function setThemeTokens(tokens: Record<string, string | null>) {
  for (const [name, value] of Object.entries(tokens)) {
    if (value === null) document.documentElement.style.removeProperty(name)
    else document.documentElement.style.setProperty(name, value)
  }
}

/**
 * Shows the theme the user chose, or else the given default, without remembering it.
 *
 * @param fallback - Default theme of the deployment.
 */
export function initTheme(fallback?: string) {
  let id = themes.some((t) => t.id === fallback) ? fallback! : DEFAULT_THEME
  try {
    const saved = localStorage.getItem(STORAGE_KEY) ?? localStorage.getItem(FORMER_STORAGE_KEY)
    if (saved && themes.some((t) => t.id === saved)) id = saved
  } catch {
    /* ignore */
  }
  showTheme(id)
  applyDiagramTheme(DEFAULT_DIAGRAM_THEME)
}
