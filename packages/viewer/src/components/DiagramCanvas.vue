<script setup lang="ts">
import { ref, shallowRef, computed, watch, onMounted } from "vue"
import MIcon from "./MIcon.vue"
import ResourceDefinitionPanel from "./ResourceDefinitionPanel.vue"
import type { InfraSnapshot } from "../types"
import type { DiagramSpec } from "../spec.types"
import { applySpecFilters, getAwsGraph } from "../lib/filter"
import { withAttributeLinks } from "../lib/attribute-links"
import { withStatementLinks } from "../lib/statement-links"
import { withContainmentLinks } from "../lib/containment-links"
import { withDerivedHierarchy } from "../lib/derived-hierarchy"
import { buildDiagramView } from "../lib/diagram-view"
import { buildEffectiveSpec, type DiagramOptions, type DiagramStats } from "../lib/options"
import { resolveRenderDecisions } from "../lib/rule-resolver"
import { computeLayout } from "../lib/layout"
import { downloadSvgAsPng } from "../lib/export-image"
import { legendItems } from "../lib/legend"
import { applyDiagramStyle } from "../lib/diagram-style"
import { applyDiagramTheme } from "../theme"
import { effectiveDiagramTheme, settings } from "../lib/settings"
import { renderSvg } from "../lib/renderer"
import type { LayoutResult } from "../lib/layout"

const props = defineProps<{
  snapshot: InfraSnapshot
  spec: DiagramSpec
  options: DiagramOptions
}>()
const emit = defineEmits<{
  (e: "stats", stats: DiagramStats): void
  (e: "set-entrypoint", arn: string): void
}>()

const svgContent = ref<string>("")
const container = ref<HTMLElement | null>(null)
const error = ref<string | null>(null)
const rendering = ref(false)
const selectedArn = ref<string>()
const selectedLabel = computed(() => {
  for (const con of current.value?.layout.containers ?? [])
    for (const n of con.children) if (n.id === selectedArn.value) return n.label
  return undefined
})
const current = shallowRef<{ layout: LayoutResult; spec: DiagramSpec }>()
/** Whether the definition panel of the selected resource is open. */
const definitionOpen = ref(false)
/** The selected resource as stored in the snapshot (the drawn one may carry viewer attributes). */
const definition = computed(() => {
  if (!definitionOpen.value || !selectedArn.value) return undefined
  const stored = new Map(getAwsGraph(props.snapshot).resources.map((r) => [r.arn, r]))
  return stored.get(selectedArn.value)
})

function draw() {
  if (!current.value) return
  applyDiagramTheme(effectiveDiagramTheme(props.options.theme))
  applyDiagramStyle(props.options.style ?? {})
  svgContent.value = renderSvg(current.value.layout, current.value.spec, {
    linksOnClick: props.options.linksOnClick,
    selectedArn: selectedArn.value,
    blockBorder: props.options.style?.["--dg-block-border"],
    resourceColors: props.options.resourceColors,
  })
}

/**
 * Click a resource to show its links (and its definition, when enabled); click it again to hide
 * them.
 */
function onClick(e: MouseEvent) {
  const arn = (e.target as Element).closest("g[data-type]")?.id
  if (!arn) return
  selectedArn.value = selectedArn.value === arn ? undefined : arn
  definitionOpen.value = props.options.showDefinitionOnClick && selectedArn.value !== undefined
}

/** Forget the selected resource, which also closes its definition panel. */
function clearSelection() {
  selectedArn.value = undefined
  definitionOpen.value = false
}

async function buildDiagram() {
  rendering.value = true
  error.value = null
  try {
    const spec = buildEffectiveSpec(props.spec, props.options)
    const graphData = withContainmentLinks(
      withStatementLinks(
        withAttributeLinks(withDerivedHierarchy(getAwsGraph(props.snapshot)), spec),
        spec
      ),
      spec
    )
    const view = buildDiagramView(graphData, spec)
    const specFiltered = applySpecFilters(view.resources, spec.filters)
    const graph = resolveRenderDecisions(specFiltered, view.links, spec)
    const layout = await computeLayout(
      graph.blocks,
      graph.links,
      graphData.hierarchy,
      spec,
      props.options.linksOverlap,
      graphData.resources
    )
    // a group drawn in several regions lists each of its subgroups once
    const subgroups = new Map<string, Set<string>>()
    for (const c of layout.containers) {
      if (c.kind !== "subgroup" || !c.groupKey) continue
      subgroups.set(c.groupKey, (subgroups.get(c.groupKey) ?? new Set()).add(c.label))
    }
    emit("stats", {
      excluded: view.excludedCount,
      collapsed: view.collapsedCount,
      drawn: graph.blocks.length,
      groups: [
        ...new Set(layout.containers.filter((c) => c.kind === "service").map((c) => c.label)),
      ],
      autoGroupKeys: [
        ...new Set(
          layout.containers
            .filter((c) => c.kind === "service" && c.autoGroup)
            .map((c) => c.groupKey!)
        ),
      ],
      subgroupKeys: [...subgroups].map(([group, titles]) => ({ group, titles: [...titles] })),
    })
    current.value = { layout, spec }
    // the selected resource is no longer drawn: its panel does not reopen if it comes back
    if (selectedLabel.value === undefined) definitionOpen.value = false
    draw()
  } catch (err) {
    error.value = String(err)
    definitionOpen.value = false
    console.error("[DiagramCanvas]", err)
  } finally {
    rendering.value = false
  }
}

/** Download the diagram as it is currently shown (selected links and legend included) as a PNG. */
async function downloadImage(filename: string) {
  const svg = container.value?.querySelector("svg")
  if (!svg) throw new Error("No diagram to export")
  const legend = legendItems(
    props.options.resourceColors,
    props.options.style?.["--dg-block-border"]
  )
  await downloadSvgAsPng(svg, filename, legend)
}
defineExpose({ downloadImage, hasDiagram: () => !!svgContent.value && !error.value })

onMounted(buildDiagram)
watch(selectedArn, draw)
watch(() => props.snapshot, clearSelection)
// Disabling the panel closes it; enabling it only takes effect at the next click
watch(
  () => props.options.showDefinitionOnClick,
  (enabled) => {
    if (!enabled) definitionOpen.value = false
  }
)
// Colours and link display only redraw the diagram, the definition panel option does not even
// redraw it; everything else recomputes the layout
const layoutKey = computed(() =>
  JSON.stringify({
    ...props.options,
    style: undefined,
    resourceColors: undefined,
    linksOnClick: undefined,
    showDefinitionOnClick: undefined,
    theme: undefined,
    config: undefined,
  })
)
watch([() => props.snapshot, () => props.spec, layoutKey], buildDiagram)
watch(
  () => [
    props.options.style,
    props.options.resourceColors,
    props.options.linksOnClick,
    props.options.theme,
    settings.diagramTheme,
  ],
  draw,
  { deep: true }
)
</script>

<template>
  <div class="diagram-canvas">
    <div class="canvas-wrapper">
      <div v-if="selectedArn && selectedLabel" class="selection">
        <span class="is-size-7">{{ selectedLabel }}</span>
        <button class="button is-small is-link" @click="emit('set-entrypoint', selectedArn)">
          <MIcon name="flag" />
          <span>Set as entrypoint</span>
        </button>
      </div>
      <div v-if="rendering" class="overlay">Rendering…</div>
      <div v-if="error" class="error-overlay">{{ error }}</div>
      <!-- eslint-disable vue/no-v-html -->
      <div
        v-if="svgContent && !error"
        ref="container"
        class="svg-container"
        @click="onClick"
        v-html="svgContent"
      />
      <!-- eslint-enable vue/no-v-html -->
      <div v-else-if="!rendering && !error" class="empty">No resources to display.</div>
    </div>
    <ResourceDefinitionPanel v-if="definition" :resource="definition" @close="clearSelection" />
  </div>
</template>

<style scoped>
.diagram-canvas {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.canvas-wrapper {
  flex: 1;
  min-height: 0;
  overflow: auto;
  background: var(--dg-canvas);
  position: relative;
}
.selection {
  position: sticky;
  top: 8px;
  left: 8px;
  z-index: 2;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin: 8px;
  padding: 6px 10px;
  background: var(--c-bg-surface);
  border: 1px solid var(--c-border);
  color: var(--c-text);
  border-radius: var(--radius);
  box-shadow: 0 2px 8px var(--c-shadow);
}
.svg-container {
  padding: 20px;
  display: inline-block;
  min-width: 100%;
}
.overlay,
.error-overlay {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 14px;
  color: var(--dg-canvas-text);
  background: var(--dg-canvas-overlay);
}
.error-overlay {
  color: var(--dg-error);
}
.empty {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100%;
  color: var(--dg-canvas-text);
  font-size: 14px;
}
</style>
