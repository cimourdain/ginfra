<script setup lang="ts">
import { computed, ref } from "vue"
import type { AwsResource } from "../types"
import type { ResourceLinks } from "../lib/resource-links"
import ResourceLinkList from "./ResourceLinkList.vue"
import UnresolvedLinkList from "./UnresolvedLinkList.vue"

const props = defineProps<{
  resource: AwsResource
  /** Undefined while they are read. */
  links?: ResourceLinks
}>()
const emit = defineEmits<{ (e: "close"): void }>()

const json = computed(() => JSON.stringify(props.resource, null, 2))

// the chosen tab is kept from one resource to the next
const chosen = ref<"resource" | "to" | "from" | "unresolved">("resource")
const tabs = computed(() => {
  const count = (n?: number) => (n === undefined ? "" : ` (${n})`)
  const unresolved = props.links?.unresolved.length
  return [
    { id: "resource", label: "Resource" },
    { id: "to", label: `Link to this resource${count(props.links?.incoming.length)}` },
    { id: "from", label: `Link from this resource${count(props.links?.outgoing.length)}` },
    ...(unresolved
      ? [{ id: "unresolved", label: `Unresolved links${count(unresolved)}` } as const]
      : []),
  ] as const
})
// a resource without unresolved links has no tab for them
const tab = computed(() =>
  tabs.value.some((t) => t.id === chosen.value) ? chosen.value : "resource"
)
</script>

<template>
  <section class="definition" aria-label="Resource definition">
    <header class="definition-head">
      <p class="definition-title">{{ resource.name || resource.id }}</p>
      <button
        class="delete"
        title="Close"
        aria-label="Close the resource definition"
        @click="emit('close')"
      />
    </header>
    <div class="tabs is-small mb-0">
      <ul role="tablist">
        <li v-for="t in tabs" :key="t.id" :class="{ 'is-active': tab === t.id }">
          <a role="tab" :aria-selected="tab === t.id" @click="chosen = t.id">{{ t.label }}</a>
        </li>
      </ul>
    </div>
    <!-- keyed: another resource starts scrolled at the top, its cards closed -->
    <pre v-if="tab === 'resource'" :key="resource.arn" class="definition-body is-size-7">{{
      json
    }}</pre>
    <div v-else :key="`${tab} ${resource.arn}`" class="definition-body" role="tabpanel">
      <p v-if="!links" class="is-size-7 px-3 py-2">Loading…</p>
      <UnresolvedLinkList
        v-else-if="tab === 'unresolved'"
        :links="links.unresolved"
        :resource="resource"
      />
      <ResourceLinkList
        v-else
        :links="tab === 'to' ? links.incoming : links.outgoing"
        :resource="resource"
        :direction="tab"
      />
    </div>
  </section>
</template>

<style scoped>
.definition {
  flex: 0 0 35%;
  min-height: 0;
  display: flex;
  flex-direction: column;
  background: var(--c-bg-surface);
  border-top: 1px solid var(--c-border);
  color: var(--c-text);
}
.definition-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 12px;
}
.definition-title {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 600;
  color: var(--c-text-strong);
}
.definition-head .delete {
  flex: none;
}
.definition .tabs {
  flex: none;
  padding: 0 12px;
}
.definition-body {
  flex: 1;
  min-height: 0;
  margin: 0;
  overflow: auto;
}
pre.definition-body {
  padding: 8px 12px;
}
</style>
