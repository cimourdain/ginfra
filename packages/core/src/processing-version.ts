/** Node only: never export it from `browser.ts`. */
import { createHash } from "node:crypto"
import { readdirSync, readFileSync } from "node:fs"

/**
 * Hash of the code processing the snapshots: a processed snapshot saved by another version of it is
 * not used. It is read from the sources, which `src/` and `dist/` both reach by this path.
 */
export function processingVersion(): string {
  const folder = new URL("../src/processing/", import.meta.url)
  const hash = createHash("sha256")
  for (const file of readdirSync(folder).sort()) {
    // line endings differ between systems
    hash.update(readFileSync(new URL(file, folder), "utf-8").replaceAll("\r\n", "\n"))
  }
  return hash.digest("hex")
}
