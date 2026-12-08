<script setup lang="ts">
import { ref } from "vue"
import type { AwsResource } from "../types"

defineProps<{ resource: AwsResource; role: string }>()
/** The definition is only rendered once opened: there may be many cards. */
const open = ref(false)
</script>

<template>
  <details class="card-resource" @toggle="open = ($event.target as HTMLDetailsElement).open">
    <summary>
      <span class="role">{{ role }}</span>
      <span class="name">{{ resource.name || resource.id }}</span>
      <span class="type">{{ resource.type }}</span>
    </summary>
    <pre v-if="open" class="is-size-7">{{ JSON.stringify(resource, null, 2) }}</pre>
  </details>
</template>

<style scoped>
.card-resource summary {
  cursor: pointer;
  overflow-wrap: anywhere;
}
.role {
  display: inline-block;
  min-width: 60px;
  color: var(--c-text-muted);
}
.name {
  margin-right: 8px;
}
.type {
  font-size: 11px;
  color: var(--c-text-muted);
}
pre {
  margin: 4px 0 8px 14px;
  padding: 8px;
  max-height: 20em;
  overflow: auto;
}
</style>
