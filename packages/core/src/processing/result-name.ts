/**
 * Names of the results saved for the viewer. A result is named after the snapshot file hash and after
 * what else it depends on, so that a change of any of them leads to another name. The viewer and the
 * inspector name them here: they must agree.
 */
import type { ProcessingRules } from "./rules.types.js"

/** @returns The SHA-256 of a text, undefined where it cannot be computed (a page over plain HTTP). */
export async function sha256(text: string): Promise<string | undefined> {
  if (!globalThis.crypto?.subtle) return undefined
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("")
}

/** The same text for equal values, whatever the order of their keys. */
const canonical = (value: unknown): string =>
  JSON.stringify(value, (_key, v: unknown) =>
    typeof v !== "object" || v === null || Array.isArray(v)
      ? v
      : Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)))
  )

/**
 * @param kind - What the result is.
 * @param snapshotHash - Hash of the snapshot file; undefined when nothing is to be saved.
 * @param inputs - Everything else the result depends on.
 * @returns The name of the result, undefined when it is not to be saved.
 */
export async function resultName(
  kind: "snapshot" | "diagram",
  snapshotHash: string | undefined,
  ...inputs: string[]
): Promise<string | undefined> {
  if (!snapshotHash) return undefined
  const rest = await sha256(inputs.join("\n"))
  return rest && `${kind}-${snapshotHash}-${rest}.json`
}

/**
 * @param snapshotHash - Hash of the snapshot file.
 * @param version - Hash of the processing code.
 * @param rules - The viewer configuration; only its link rules matter.
 * @returns The name of the processed snapshot.
 */
export function processedSnapshotName(
  snapshotHash: string | undefined,
  version: string,
  { attributeLinks, statementLinks, containmentLinks }: ProcessingRules
): Promise<string | undefined> {
  const rules = canonical({ attributeLinks, statementLinks, containmentLinks })
  return resultName("snapshot", snapshotHash, version, rules)
}
