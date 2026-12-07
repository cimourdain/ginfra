import type { ResourceColorRule } from "./options"

/** One custom style, as shown in the legend. */
export interface LegendItem {
  label: string
  background: string
  border: string
  text: string
}

/**
 * Legend of the custom resource styles. The colours a style does not set are those of the diagram
 * theme.
 *
 * @param rules - Custom resource styles of the diagram configuration.
 * @param blockBorder - Border colour picked for every resource, used by the styles which set none.
 */
export function legendItems(
  rules: readonly ResourceColorRule[],
  blockBorder?: string
): LegendItem[] {
  return rules
    .filter((rule) => rule.attribute.trim() && rule.regex) // the others are never applied
    .map((rule) => ({
      label: rule.name || `${rule.attribute} matches ${rule.regex}`,
      background: rule.background || "var(--dg-block-bg)",
      border: rule.border || blockBorder || "var(--dg-block-border)",
      text: rule.text || "var(--dg-block-text)",
    }))
}
