<script setup lang="ts">
import { computed } from "vue"
import type { AwsResource } from "../types"

const props = defineProps<{ resource: AwsResource }>()
const emit = defineEmits<{ (e: "close"): void }>()

const json = computed(() => JSON.stringify(props.resource, null, 2))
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
    <!-- keyed: another resource starts scrolled at the top -->
    <pre :key="resource.arn" class="definition-json is-size-7">{{ json }}</pre>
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
.definition-json {
  flex: 1;
  min-height: 0;
  margin: 0;
  padding: 8px 12px;
  overflow: auto;
}
</style>
