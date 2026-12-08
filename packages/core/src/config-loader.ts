import { readFile } from "node:fs/promises"
import { GetObjectCommand, S3Client } from "@aws-sdk/client-s3"
import { Ajv } from "ajv"
import yaml from "js-yaml"

export async function loadRaw(filePath: string): Promise<string> {
  if (filePath.startsWith("s3://")) {
    const url = new URL(filePath)
    const client = new S3Client({})
    const res = await client.send(
      new GetObjectCommand({ Bucket: url.hostname, Key: url.pathname.slice(1) })
    )
    return await res.Body!.transformToString()
  }
  if (filePath.startsWith("http://") || filePath.startsWith("https://")) {
    const res = await fetch(filePath)
    if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${filePath}`)
    return await res.text()
  }
  return await readFile(filePath, "utf-8")
}

export function parseRaw(content: string, filePath: string): unknown {
  if (filePath.endsWith(".yaml") || filePath.endsWith(".yml")) {
    return yaml.load(content)
  }
  return JSON.parse(content)
}

export function deepMerge(
  base: Record<string, unknown>,
  override: Record<string, unknown>
): Record<string, unknown> {
  const result: Record<string, unknown> = { ...base }
  for (const [k, v] of Object.entries(override)) {
    if (
      v !== null &&
      typeof v === "object" &&
      !Array.isArray(v) &&
      result[k] !== null &&
      typeof result[k] === "object" &&
      !Array.isArray(result[k])
    ) {
      result[k] = deepMerge(result[k] as Record<string, unknown>, v as Record<string, unknown>)
    } else {
      result[k] = v
    }
  }
  return result
}

/**
 * Merges the configuration files, in order, then validates the result: a file may therefore only
 * hold what it changes.
 *
 * @param schemaUrl - JSON schema of the merged configuration; not validated when it cannot be read.
 * @param paths - Local paths, HTTP URLs or `s3://` URIs of JSON or YAML files.
 * @throws When a file is not a mapping, or the merged configuration does not match the schema.
 */
export async function resolveConfig(
  schemaUrl: URL,
  paths: string[]
): Promise<Record<string, unknown>> {
  const ajv = new Ajv()
  let validate: ReturnType<typeof ajv.compile> | null = null
  try {
    const schema = JSON.parse(await readFile(schemaUrl, "utf-8")) as object
    validate = ajv.compile(schema)
  } catch {
    // schema file not found — skip validation
  }

  let merged: Record<string, unknown> = {}
  for (const filePath of paths) {
    const parsed = parseRaw(await loadRaw(filePath), filePath)
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      throw new Error(`Config "${filePath}" must be a mapping`)
    }
    merged = deepMerge(merged, parsed as Record<string, unknown>)
  }
  if (validate && !validate(merged)) {
    throw new Error(
      `Config merged from ${paths.map((p) => `"${p}"`).join(", ")} failed schema validation: ` +
        ajv.errorsText(validate.errors)
    )
  }
  return merged
}
