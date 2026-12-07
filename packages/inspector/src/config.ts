import { resolveConfig } from "@ginfra/core"
import type { AwsProfileConfig } from "./aws/types.js"

/** The merged configuration files of a scan. */
export type InspectorConfig = {
  namePrefix?: string
  cloudProvidersProfiles?: { aws?: Record<string, AwsProfileConfig> }
}

/**
 * Merges the configuration files, in order (later files win, objects are merged deeply).
 * A file is JSON or YAML; a path may be local, an HTTP URL or an `s3://` URI.
 *
 * No schema validates them (there is no schema file): the shape is checked by use.
 */
export async function loadInspectorConfig(paths: string[]): Promise<InspectorConfig> {
  const noSchema = new URL("file:///nonexistent/inspector-config.schema.json")
  return (await resolveConfig(noSchema, paths)) as InspectorConfig
}

/** Checks the part of a profile the scan relies on, and reads it from the tag filters of the command line. */
export function checkProfile(
  name: string,
  profile: AwsProfileConfig | undefined
): AwsProfileConfig {
  if (!profile) throw new Error(`Profile "${name}" not found in cloudProvidersProfiles.aws`)
  for (const f of profile.filters?.tags ?? []) {
    if (!f.key) throw new Error(`Profile "${name}": a tag filter has no "key"`)
  }
  return profile
}

/** Parses `Key=Value` or `Key` tag filters. */
export function parseTagFilters(raw: string[]): { key: string; value?: string }[] {
  return raw.map((entry) => {
    const eq = entry.indexOf("=")
    return eq === -1 ? { key: entry } : { key: entry.slice(0, eq), value: entry.slice(eq + 1) }
  })
}
