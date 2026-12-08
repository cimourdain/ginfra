import { resolveConfig } from "@ginfra/core"
import type { AwsInspectionConfig, TagFilter } from "./aws/types.js"

/** The merged configuration files of a scan. */
export type InspectorConfig = {
  namePrefix?: string
  cloudProvidersInspections?: { aws?: Record<string, AwsInspectionConfig> }
}

/**
 * Merges the configuration files, in order (later files win, objects are merged deeply).
 * A file is JSON or YAML; a path may be local, an HTTP URL or an `s3://` URI.
 *
 * The inspector does not validate them against `models/inspector-config.schema.json`,
 * which documents their shape (and is tested against `checkInspection`): the shape is checked by use.
 */
export async function loadInspectorConfig(paths: string[]): Promise<InspectorConfig> {
  const noSchema = new URL("file:///nonexistent/inspector-config.schema.json")
  return (await resolveConfig(noSchema, paths)) as InspectorConfig
}

/**
 * Checks the part of an inspection configuration the scan relies on. A filter which cannot be applied is an error:
 * ignoring it would put in the snapshot resources meant to be left out.
 *
 * @throws When the inspection is missing or its filters are malformed.
 */
export function checkInspection(
  name: string,
  inspection: AwsInspectionConfig | undefined
): AwsInspectionConfig {
  if (!inspection) {
    throw new Error(`Inspection "${name}" not found in cloudProvidersInspections.aws`)
  }
  const fail = (message: string): never => {
    throw new Error(`Inspection "${name}": ${message}`)
  }
  const checkKeys = (value: object, path: string, allowed: string[]) => {
    const unknown = Object.keys(value).find((k) => !allowed.includes(k))
    if (unknown) fail(`unknown key "${path}.${unknown}" (allowed: ${allowed.join(", ")})`)
  }
  const checkTags = (tags: TagFilter, path: string) => {
    if (typeof tags !== "object" || tags === null || Array.isArray(tags)) {
      fail(`"${path}" must be a map of tag key to value`)
    }
    for (const [key, value] of Object.entries(tags)) {
      if (value !== null && typeof value !== "string") {
        fail(`"${path}.${key}" must be a string, or null for any value`)
      }
    }
  }

  const { tags, anyOf } = inspection.filters ?? {}
  checkKeys(inspection.filters ?? {}, "filters", ["tags", "anyOf"])
  if (tags !== undefined) checkTags(tags, "filters.tags")
  if (anyOf !== undefined) {
    if (!Array.isArray(anyOf) || !anyOf.length) fail(`"filters.anyOf" must be a non-empty list`)
    anyOf.forEach((alternative, i) => {
      const path = `filters.anyOf[${i}]`
      checkKeys(alternative ?? {}, path, ["tags"])
      checkTags(alternative?.tags, `${path}.tags`)
      // without tags, the alternative would let every resource pass
      if (!Object.keys(alternative.tags).length) fail(`"${path}.tags" is empty`)
    })
  }
  return inspection
}

/** Parses `Key=Value` or `Key` (any value) tag filters. */
export function parseTagFilters(raw: string[]): TagFilter {
  return Object.fromEntries(
    raw.map((entry) => {
      const eq = entry.indexOf("=")
      return eq === -1 ? [entry, null] : [entry.slice(0, eq), entry.slice(eq + 1)]
    })
  )
}
