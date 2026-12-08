<script setup lang="ts">
import type { AwsResource } from "../types"
import type { ResourceLink } from "../lib/resource-links"
import ResourceCard from "./ResourceCard.vue"

const props = defineProps<{
  links: ResourceLink[]
  /** The drawn resource. */
  resource: AwsResource
  direction: "to" | "from"
}>()

/** Most resources of a link to a group shown as cards. */
const MAX_MATCHED = 20

const matched = (link: ResourceLink) => link.pattern?.targets.length ?? 0

/**
 * The resources a link was built from, but the drawn one (its definition has its own tab), each
 * once: the other end, then those followed or read to find it.
 */
function used(link: ResourceLink) {
  const cards = new Map<string, { role: string; resource: AwsResource }>()
  const add = (role: string, resource: AwsResource) => {
    if (resource.arn !== props.resource.arn && !cards.has(resource.arn)) {
      cards.set(resource.arn, { role, resource })
    }
  }
  const end = props.direction === "to" ? "from" : "to"
  if (link.other) add(end, link.other)
  if (link.member) add("member", link.member)
  for (const source of link.sources) {
    for (const hop of source.through) add("through", hop)
    add("read on", source.holder)
  }
  for (const target of link.pattern?.targets.slice(0, MAX_MATCHED) ?? []) add(end, target)
  return [...cards.values()]
}
</script>

<template>
  <p v-if="!links.length" class="empty is-size-7">No link {{ direction }} this resource.</p>
  <ul v-else class="links is-size-7">
    <li v-for="(link, i) in links" :key="i">
      <p class="title-line">
        <span class="label-text">{{ link.label }}</span>
        <strong v-if="link.other">{{ link.other.name || link.other.id }}</strong>
        <template v-else-if="link.pattern">
          <strong>{{ link.pattern.wording.join(", ") }}</strong>
          <span class="muted">
            ({{ matched(link) }} resource{{ matched(link) > 1 ? "s" : "" }})
          </span>
        </template>
        <span v-if="link.member" class="muted">
          through its member {{ link.member.name || link.member.id }}
        </span>
      </p>
      <p v-if="!link.sources.length" class="muted">From the grouping of the resources.</p>
      <p v-for="(source, j) in link.sources" :key="j" class="muted source">
        <code>{{ source.attribute }}</code> of {{ source.holder.name || source.holder.id }}:
        <code>{{ source.value }}</code>
      </p>
      <ResourceCard v-for="c in used(link)" :key="c.resource.arn" v-bind="c" />
      <p v-if="matched(link) > MAX_MATCHED" class="muted">
        And {{ matched(link) - MAX_MATCHED }} more resources.
      </p>
    </li>
  </ul>
</template>

<style scoped>
.empty {
  padding: 8px 12px;
}
.links li {
  padding: 8px 12px;
  border-bottom: 1px solid var(--c-border);
}
.label-text {
  margin-right: 6px;
}
.muted {
  color: var(--c-text-muted);
}
.source {
  overflow-wrap: anywhere;
}
</style>
