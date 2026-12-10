import { clearColorCache, resolveColor } from "./renderer"

/** A colour of the diagram palette (a `--dg-*` token of theme/diagram.css) the user can change. */
export interface StyleToken {
  token: string
  label: string
  group: "Canvas" | "Groups" | "Resources" | "Links"
}

export const STYLE_TOKENS: StyleToken[] = [
  { token: "--dg-canvas", label: "Background", group: "Canvas" },
  { token: "--dg-account-border", label: "Account group", group: "Groups" },
  { token: "--dg-region-border", label: "Region group", group: "Groups" },
  { token: "--dg-container-border", label: "Service group", group: "Groups" },
  { token: "--dg-external-border", label: "Stand-in account / region", group: "Groups" },
  { token: "--dg-text-on-dark", label: "Group title (on dark fill)", group: "Groups" },
  { token: "--dg-text-on-light", label: "Group title (on light fill)", group: "Groups" },
  { token: "--dg-block-bg", label: "Resource background", group: "Resources" },
  { token: "--dg-block-border", label: "Resource border", group: "Resources" },
  { token: "--dg-block-text", label: "Resource text", group: "Resources" },
  { token: "--dg-link", label: "Link", group: "Links" },
  { token: "--dg-link-label", label: "Link label", group: "Links" },
  { token: "--dg-label-halo", label: "Link label outline", group: "Links" },
]

const HEX = /^#[0-9a-f]{6}$/i
const root = () => document.documentElement

/** Any CSS colour as #rrggbb (alpha is dropped); #000000 when it cannot be resolved. */
export const toHex = (css: string): string => {
  if (HEX.test(css)) return css.toLowerCase()
  const rgb = resolveColor(css)
  return rgb
    ? `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`
    : "#000000"
}

let defaults: Record<string, string> | undefined
let defaultsTheme: string | undefined

/** Colours of the active diagram theme, captured before any user override is applied. */
export function defaultColors(): Record<string, string> {
  // the defaults belong to a diagram theme: recapture them when it changes
  if (defaultsTheme !== root().dataset.diagramTheme) {
    defaults = undefined
    defaultsTheme = root().dataset.diagramTheme
  }
  if (!defaults) {
    // overrides of a previous call would hide the theme colours
    for (const { token } of STYLE_TOKENS) root().style.removeProperty(token)
    clearColorCache()
    const cs = getComputedStyle(root())
    defaults = Object.fromEntries(
      STYLE_TOKENS.map((t) => [t.token, toHex(cs.getPropertyValue(t.token).trim())])
    )
  }
  return defaults
}

/** Apply the user's colour overrides (token → #rrggbb) on top of the diagram theme. */
export function applyDiagramStyle(style: Record<string, string>) {
  defaultColors() // capture the theme colours first
  for (const { token } of STYLE_TOKENS) {
    const value = style[token]
    if (value && HEX.test(value)) root().style.setProperty(token, value)
    else root().style.removeProperty(token)
  }
  clearColorCache()
}
