<script setup lang="ts">
import { processedSnapshotName, processSnapshot, resultName } from "@ginfra/core"
import pipelineVersion, { processingVersion } from "virtual:pipeline-version"
import { getAwsGraph, type AwsGraphData } from "@ginfra/core"
import { ref, shallowRef, computed, watch, onMounted } from "vue"
import MIcon from "./MIcon.vue"
import ResourceDefinitionPanel from "./ResourceDefinitionPanel.vue"
import type { InfraSnapshot } from "../types"
import type { DiagramSpec } from "../spec.types"
import { buildDiagramResult, type DiagramBuild } from "../lib/diagram-build"
import { readResult, saveResult } from "../lib/diagram-cache"
import { buildDiagramView } from "../lib/diagram-view"
import { resourceLinks, type ResourceLinks } from "../lib/resource-links"
import {
  buildEffectiveSpec,
  layoutKey,
  type DiagramOptions,
  type DiagramStats,
} from "../lib/options"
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
  /** Hash of the snapshot file; undefined when nothing about it is to be saved. */
  snapshotHash?: string
  /** Whether the options come from a configuration file: only then is the diagram saved. */
  fileConfig: boolean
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
/** The links of the resource of the definition panel, once read. */
const definitionLinks = shallowRef<ResourceLinks>()
let latestLinks = 0

/** Reads the links of the shown definition, which a diagram read from a saved result has not. */
async function readLinks() {
  const request = ++latestLinks
  definitionLinks.value = undefined
  const arn = definition.value?.arn
  if (!arn) return
  const { snapshot, spec, options, snapshotHash } = props
  try {
    const graph = await processedSnapshot(snapshot, spec, snapshotHash)
    const { mergedInto } = buildDiagramView(graph, buildEffectiveSpec(spec, options))
    if (request === latestLinks) definitionLinks.value = resourceLinks(graph, arn, mergedInto)
  } catch (err) {
    console.error("[DiagramCanvas] links", err)
    if (request === latestLinks)
      definitionLinks.value = { incoming: [], outgoing: [], unresolved: [] }
  }
}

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

/** The processed snapshot, kept while the diagrams of the same snapshot are built. */
let processed: { snapshot: InfraSnapshot; spec: DiagramSpec; graph: AwsGraphData } | undefined

/** @returns The processed snapshot: kept in memory, else saved, else computed and saved. */
async function processedSnapshot(snapshot: InfraSnapshot, spec: DiagramSpec, hash?: string) {
  if (processed?.snapshot === snapshot && processed.spec === spec) return processed.graph
  const name = await processedSnapshotName(hash, processingVersion, spec)
  let graph = name ? await readResult<AwsGraphData>(name) : undefined
  if (!graph) {
    graph = processSnapshot(snapshot, spec)
    if (name) saveResult(name, graph)
  }
  processed = { snapshot, spec, graph }
  return graph
}

/** The diagram shown, and what it was built from. */
let built: { name?: string; layout: string; saved: boolean; result: DiagramBuild } | undefined
// a build is dropped when a newer one started meanwhile
let latestBuild = 0

/** Saves the diagram shown, when its options come from a configuration file. */
function saveDiagram() {
  if (!props.fileConfig || !built?.name || built.saved) return
  // the options may just have changed, the diagram of the new ones not being built yet
  if (built.layout !== layoutKey(props.options)) return
  saveResult(built.name, built.result)
  built.saved = true
}

async function buildDiagram() {
  const build = ++latestBuild
  const { snapshot, spec, options, snapshotHash } = props
  const layout = layoutKey(options)
  rendering.value = true
  error.value = null
  built = undefined
  try {
    const name = await resultName(
      "diagram",
      snapshotHash,
      pipelineVersion,
      JSON.stringify(spec),
      layout
    )
    let result = name ? await readResult<DiagramBuild>(name) : undefined
    const saved = result !== undefined
    if (!result) {
      const graph = await processedSnapshot(snapshot, spec, snapshotHash)
      result = await buildDiagramResult(graph, spec, options)
    }
    if (build !== latestBuild) return
    built = { name, layout, saved, result }
    saveDiagram()
    emit("stats", result.stats)
    current.value = { layout: result.layout, spec: buildEffectiveSpec(spec, options) }
    // the selected resource is no longer drawn: its panel does not reopen if it comes back
    if (selectedLabel.value === undefined) definitionOpen.value = false
    draw()
  } catch (err) {
    if (build !== latestBuild) return
    error.value = String(err)
    definitionOpen.value = false
    console.error("[DiagramCanvas]", err)
  } finally {
    if (build === latestBuild) rendering.value = false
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
// the layout of the options also decides which resources are collapsed
watch([definition, () => props.spec, () => layoutKey(props.options)], readLinks)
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
// redraw it; everything else rebuilds it
const currentLayout = computed(() => layoutKey(props.options))
watch([() => props.snapshot, () => props.spec, currentLayout], buildDiagram)
// the shown diagram may become the one of a file, when its configuration is saved
watch(() => props.fileConfig, saveDiagram)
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
    <ResourceDefinitionPanel
      v-if="definition"
      :resource="definition"
      :links="definitionLinks"
      @close="clearSelection"
    />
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
