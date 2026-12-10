import type { AWSLink, LinkSource } from "./graph.js"

/**
 * Collects the links of a rule generation. Two resources already linked in that direction are not
 * linked again, whatever the wording; with the same wording, the new source is added to the link.
 *
 * @param existing - Links of the previous generations, which are left as they are.
 * @returns The new links, and the function adding one.
 */
export function linkCollector(existing: readonly AWSLink[]) {
  const links: AWSLink[] = []
  const linked = new Map<string, AWSLink | undefined>(
    existing.map((l) => [`${l.from}|${l.to}`, undefined])
  )
  const add = (link: Omit<AWSLink, "sources">, source: LinkSource) => {
    const key = `${link.from}|${link.to}`
    if (!linked.has(key)) {
      const added = { ...link, sources: [source] }
      linked.set(key, added)
      links.push(added)
      return
    }
    const known = linked.get(key)
    if (known?.kind !== link.kind) return
    const same = (s: LinkSource) =>
      s.holder === source.holder && s.attribute === source.attribute && s.value === source.value
    if (!known.sources!.some(same)) known.sources!.push(source)
  }
  return { links, add }
}
