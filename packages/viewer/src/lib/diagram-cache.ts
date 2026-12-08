/**
 * Results saved by the server (`/processed/`) so that a diagram is not computed again: the processed
 * snapshot (its resources with the generated groups and links) and the diagram built from it with a
 * configuration. See `resultName` of `@ginfra/core` for their names.
 */
import { Logger } from "@ginfra/core"

const fileLogger = new Logger("lib/diagram-cache")

/** @returns The saved result, undefined when there is none or it cannot be read. */
export async function readResult<T>(name: string): Promise<T | undefined> {
  try {
    const res = await fetch(`/processed/${name}`)
    if (res.status === 404) return undefined
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return (await res.json()) as T
  } catch (err) {
    fileLogger.warn("Could not read a saved result", { name, err })
    return undefined
  }
}

/** Saves a result, without waiting for it: a failure only means it will be computed again. */
export function saveResult(name: string, result: unknown): void {
  fetch(`/processed/${name}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(result),
  })
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
    })
    .catch((err) => fileLogger.debug("Could not save a result", { name, err }))
}
