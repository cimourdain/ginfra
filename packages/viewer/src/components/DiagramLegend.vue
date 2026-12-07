<script setup lang="ts">
import { computed } from "vue"
import { legendItems } from "../lib/legend"
import type { ResourceColorRule } from "../lib/options"

const props = defineProps<{
  /** Custom resource styles of the diagram configuration. */
  rules: ResourceColorRule[]
  /** Border colour picked for every resource, used by the styles which set none. */
  blockBorder?: string
}>()

const items = computed(() => legendItems(props.rules, props.blockBorder))
</script>

<template>
  <footer v-if="items.length" class="legend" aria-label="Diagram legend">
    <ul>
      <li v-for="(item, i) in items" :key="i">
        <span
          class="swatch"
          :style="{ background: item.background, borderColor: item.border, color: item.text }"
          aria-hidden="true"
          >Aa</span
        >
        <span>{{ item.label }}</span>
      </li>
    </ul>
  </footer>
</template>

<style scoped>
.legend {
  flex: none;
  max-height: 25vh;
  overflow-y: auto;
  padding: 8px 16px;
  background: var(--c-bg-surface);
  border-top: 1px solid var(--c-border);
  color: var(--c-text);
  font-size: 12px;
}
ul {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 24px;
}
li {
  display: flex;
  align-items: center;
  gap: 8px;
}
.swatch {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border: 2px solid;
  border-radius: 4px;
  font-size: 11px;
}
</style>
