/**
 * Resolution of the viewer configuration served by the dev server and the Lambda
 * handler (Node only: never import it from
 * `src/`).
 */
import { pathToFileURL } from "node:url"
import { resolveConfig } from "../../core/src/config-loader.ts"
import type { DiagramSpec } from "../src/spec.types.ts"

/**
 * Merges the viewer configuration files and validates the result against the viewer JSON schema.
 *
 * @param paths - Local paths or remote URLs, merged in order.
 * @returns The merged diagram specification.
 */
export async function resolveDiagramEngineSpec(
  paths: string[],
  schemaPath?: string
): Promise<DiagramSpec> {
  const schemaUrl = schemaPath
    ? pathToFileURL(schemaPath)
    : new URL("../../../models/viewer-diagram-engine-spec.schema.json", import.meta.url)
  return (await resolveConfig(schemaUrl, paths)) as unknown as DiagramSpec
}
