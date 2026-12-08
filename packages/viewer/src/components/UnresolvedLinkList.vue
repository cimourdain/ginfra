<script setup lang="ts">
import type { AwsResource } from "../types"
import type { UnresolvedResourceLink } from "../lib/resource-links"
import ResourceCard from "./ResourceCard.vue"

const props = defineProps<{
  links: UnresolvedResourceLink[]
  /** The drawn resource. */
  resource: AwsResource
}>()

/** The policies a permission was read on, but the drawn resource, each once. */
const holders = (link: UnresolvedResourceLink) => [
  ...new Map(
    link.sources
      .map((s) => s.holder)
      .filter((holder) => holder.arn !== props.resource.arn)
      .map((holder) => [holder.arn, holder])
  ).values(),
]
</script>

<template>
  <ul class="links is-size-7">
    <li v-for="(link, i) in links" :key="i">
      <p class="value">
        <span class="label-text">{{ link.label }}{{ link.incoming ? " from" : "" }}</span>
        <strong>{{ link.value }}</strong>
        <span v-if="link.member" class="muted">
          through its member {{ link.member.name || link.member.id }}
        </span>
      </p>
      <p class="muted">No link: {{ link.reason }}.</p>
      <p v-for="(source, j) in link.sources" :key="j" class="muted value">
        <code>{{ source.attribute }}</code> of {{ source.holder.name || source.holder.id }}
      </p>
      <ResourceCard v-for="h in holders(link)" :key="h.arn" role="read on" :resource="h" />
    </li>
  </ul>
</template>

<style scoped>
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
.value {
  overflow-wrap: anywhere;
}
</style>
