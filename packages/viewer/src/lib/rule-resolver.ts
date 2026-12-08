import { matchesSelectorList } from "@ginfra/core"
import type { AwsResource, AWSLink } from "../types"
import type {
  DiagramSpec,
  RenderDecision,
  RenderAsBlock,
  RenderAsLink,
  Selector,
} from "../spec.types"

export interface ResolvedBlock {
  kind: "block"
  resource: AwsResource
  render: RenderAsBlock
}

export interface ResolvedLink {
  kind: "link"
  resource: AwsResource
  render: RenderAsLink
  sourceArn: string
  targetArn: string
}

export interface ResolvedGraph {
  blocks: ResolvedBlock[]
  links: ResolvedLink[]
}

export function resolveRenderDecisions(
  resources: AwsResource[],
  snapshotLinks: AWSLink[],
  spec: DiagramSpec
): ResolvedGraph {
  const blocks: ResolvedBlock[] = []
  const links: ResolvedLink[] = []

  for (const resource of resources) {
    const decision = resolveDecision(resource, spec)
    if (decision.as === "hidden") continue

    if (decision.as === "block") {
      const render =
        resource.attributes.collapsed !== undefined
          ? { ...decision, attributes: [...(decision.attributes ?? []), "collapsed"] }
          : decision
      blocks.push({ kind: "block", resource, render })
    } else if (decision.as === "link") {
      // Resolve from/to ARNs from all resources (not just filtered)
      const sourceArn = findArn(resource, decision.from, resources)
      const targetArn = findArn(resource, decision.to, resources)
      if (sourceArn && targetArn) {
        links.push({ kind: "link", resource, render: decision, sourceArn, targetArn })
      }
    }
  }

  // Emit functional links from the snapshot (unless a rule already emits the same pair)
  const byArn = new Map(resources.map((r) => [r.arn, r]))
  const blockArns = new Set(blocks.map((b) => b.resource.arn))
  for (const link of snapshotLinks) {
    const source = byArn.get(link.from)
    if (!source || !blockArns.has(link.from) || !blockArns.has(link.to)) continue
    if (links.some((l) => l.sourceArn === link.from && l.targetArn === link.to)) continue
    links.push({
      kind: "link",
      resource: source,
      render: {
        as: "link",
        from: { arn: link.from },
        to: { arn: link.to },
        label: { static: link.kind, reverse: link.reverseLabel },
        direction: "forward",
      },
      sourceArn: link.from,
      targetArn: link.to,
    })
  }

  // Filter links so both endpoints exist as blocks
  const filtered = links.filter((l) => blockArns.has(l.sourceArn) && blockArns.has(l.targetArn))

  return { blocks, links: filtered }
}

function resolveDecision(resource: AwsResource, spec: DiagramSpec): RenderDecision {
  // Start with no decision; rules are applied in order (last wins per property)
  let merged: RenderDecision | null = null

  for (const rule of spec.rules) {
    if (matchesSelectorList(resource, rule.match)) {
      merged = mergeDecisions(merged, rule.render)
    }
  }

  // Per-ARN override has highest priority
  const override = spec.overrides?.[resource.arn]
  if (override) merged = mergeDecisions(merged, override)

  return merged ?? { as: "block", position: { type: "auto" } }
}

function mergeDecisions(base: RenderDecision | null, patch: RenderDecision): RenderDecision {
  if (!base || base.as !== patch.as) return patch
  if (patch.as === "hidden") return patch
  if (patch.as === "link") return { ...base, ...patch } as RenderDecision
  // block merge — deep merge style properties
  const b = base as RenderAsBlock
  const p = patch as RenderAsBlock
  return {
    as: "block",
    parent: p.parent ?? b.parent,
    attributes: p.attributes ?? b.attributes,
    icon: p.icon ? { ...b.icon, ...p.icon } : b.icon,
    style: { ...b.style, ...p.style },
    position: p.position ?? b.position,
    order: p.order ?? b.order,
  }
}

function findArn(_resource: AwsResource, selector: Selector, all: AwsResource[]): string {
  // If selector points to the resource itself
  if ("arn" in selector) return selector.arn
  // Otherwise find first matching resource in the full list
  const match = all.find((r) => matchesSelectorList(r, selector))
  return match?.arn ?? ""
}
