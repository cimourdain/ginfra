import type { DiagramSpec } from "../spec.types"

export async function loadMergedSpec(): Promise<DiagramSpec> {
  const res = await fetch("/viewer-config.json")
  if (!res.ok) throw new Error(`Failed to load viewer config: HTTP ${res.status}`)
  return (await res.json()) as DiagramSpec
}
