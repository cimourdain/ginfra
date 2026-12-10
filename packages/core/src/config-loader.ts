import { existsSync, readdirSync, readFileSync } from "node:fs"
import { readFile } from "node:fs/promises"
import { dirname, isAbsolute, join, resolve } from "node:path"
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

const isUrl = (path: string) => /^[a-z][a-z0-9+.-]*:\/\//i.test(path)

/**
 * @returns The path of a file named by the `extends` of another: an URL or an absolute path as is, else
 *   relative to the file which names it (an URL when that file is one).
 */
export function resolveExtendsPath(base: string, from: string): string {
  if (isUrl(base) || isAbsolute(base)) return base
  return isUrl(from) ? new URL(base, from).href : resolve(dirname(from), base)
}

/**
 * Reads a configuration file and the files it extends. A file extends others with an `extends` key:
 * a path, or a list of paths (the later ones win). A path is relative to the file naming it. The bases
 * are merged first, then the content of the file; the key itself is not in the result.
 *
 * @param filePath - Local path, HTTP URL or `s3://` URI of a JSON or YAML file.
 * @param read - Reads the text of a file; by default local files, HTTP URLs and S3 objects.
 * @throws When a file is not a mapping, `extends` is not a path or a list of paths, or files extend
 *   each other in a loop.
 */
export async function resolveExtends(
  filePath: string,
  read: (path: string) => Promise<string> = loadRaw,
  chain: readonly string[] = []
): Promise<Record<string, unknown>> {
  if (chain.includes(filePath)) {
    throw new Error(`Config files extend each other: ${[...chain, filePath].join(" > ")}`)
  }
  const parsed = parseRaw(await read(filePath), filePath)
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error(`Config "${filePath}" must be a mapping`)
  }
  const { extends: extended, ...own } = parsed as Record<string, unknown>
  const bases = extended === undefined ? [] : Array.isArray(extended) ? extended : [extended]
  if (!bases.every((b) => typeof b === "string" && b !== "")) {
    throw new Error(`"extends" of "${filePath}" must be a path, or a list of paths`)
  }
  let merged: Record<string, unknown> = {}
  for (const base of bases as string[]) {
    merged = deepMerge(
      merged,
      await resolveExtends(resolveExtendsPath(base, filePath), read, [...chain, filePath])
    )
  }
  return deepMerge(merged, own)
}

/** @returns The paths a configuration file extends, as written; none when it does not. */
export function extendsOf(content: unknown): string[] {
  const extended =
    typeof content === "object" && content !== null
      ? (content as { extends?: unknown }).extends
      : undefined
  return (Array.isArray(extended) ? extended : [extended]).filter(
    (b): b is string => typeof b === "string" && b !== ""
  )
}

/**
 * The files of a local folder which no other file of the folder extends, sorted: where a folder holds
 * a file extending a base, which another file extends, the last of the chain is the one in use.
 *
 * @param pattern - The names of the files to consider.
 * @returns The names; none when the folder is missing.
 */
export function leafFiles(folder: string, pattern: RegExp): { files: string[]; leaves: string[] } {
  const base = resolve(folder)
  if (!existsSync(base)) return { files: [], leaves: [] }
  const files = readdirSync(base)
    .filter((name) => pattern.test(name))
    .sort()
  const extended = new Set<string>()
  for (const name of files) {
    const path = join(base, name)
    try {
      for (const target of extendsOf(parseRaw(readFileSync(path, "utf-8"), path))) {
        extended.add(resolveExtendsPath(target, path))
      }
    } catch {
      // a file which cannot be read is reported when it is used
    }
  }
  return { files, leaves: files.filter((name) => !extended.has(join(base, name))) }
}

/**
 * Merges the configuration files, in order, each with the files it extends (see `resolveExtends`), then
 * validates the result: a file may therefore only hold what it changes.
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
    merged = deepMerge(merged, await resolveExtends(filePath))
  }
  if (validate && !validate(merged)) {
    throw new Error(
      `Config merged from ${paths.map((p) => `"${p}"`).join(", ")} failed schema validation: ` +
        ajv.errorsText(validate.errors)
    )
  }
  return merged
}
