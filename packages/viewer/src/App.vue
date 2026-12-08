<script setup lang="ts">
import { ref, computed, onMounted } from "vue"
import MIcon from "./components/MIcon.vue"
import DiagramCanvas from "./components/DiagramCanvas.vue"
import DiagramLegend from "./components/DiagramLegend.vue"
import SnapshotSelector from "./components/SnapshotSelector.vue"
import type { InfraSnapshot } from "./types"
import type { DiagramSpec } from "./spec.types"
import { flattenAwsResources } from "./lib/filter"
import { loadMergedSpec } from "./lib/spec-loader"
import SettingsPage from "./components/SettingsPage.vue"
import DiagramOptionsForm from "./components/DiagramOptionsForm.vue"
import { buildShareLink, readShareLink } from "./lib/share-link"
import {
  emptyOptions,
  findDiagramViewConfig,
  layoutKey,
  listDiagramViewConfigs,
  loadDiagramViewConfig,
  type DiagramOptions,
  type DiagramStats,
} from "./lib/options"
import { defaultInteractivity, settings, snapshotViewConfig } from "./lib/settings"

const snapshot = ref<InfraSnapshot | null>(null)
const spec = ref<DiagramSpec | null>(null)
const options = ref<DiagramOptions>(emptyOptions(defaultInteractivity()))
const stats = ref<DiagramStats>({
  excluded: 0,
  collapsed: 0,
  drawn: 0,
  groups: [],
  autoGroupKeys: [],
})
const specError = ref<string | null>(null)
/** Why a Diagram View Configuration of the settings was not applied to the snapshot shown. */
const viewConfigError = ref<string | null>(null)
const specLoading = ref(true)
const snapshotLoading = ref(true)
// a loaded snapshot is only drawn once the diagram spec is there too
const diagramLoading = computed(
  () => snapshotLoading.value || preparing.value || (snapshot.value !== null && specLoading.value)
)
const snapshotError = ref<string | null>(null)
const navMenuOpen = ref(false)
const configOpen = ref(false)
const panelOpen = ref(true)
const menuOpen = ref(true)
const page = ref<"diagram" | "settings">("diagram")
const pages = [
  { id: "diagram", label: "Diagram", icon: "schema" },
  { id: "settings", label: "Settings", icon: "settings" },
] as const

// View shared through the URL: applied once, when its snapshot is loaded
const shared = readShareLink()
const snapshotFile = ref<string | null>(null)
// diagram files source of the loaded snapshot; null for an uploaded one
const snapshotSource = ref<string | null>(null)
const linkCopied = ref(false)
const canvas = ref<InstanceType<typeof DiagramCanvas> | null>(null)
const snapshotHash = ref<string>()
/** Layout of the last configuration file loaded or saved, to tell whether it is still shown. */
const fileLayout = ref<string>()
const fileConfig = computed(() => fileLayout.value === layoutKey(options.value))
/** Set while the default configuration of a snapshot is read, before drawing it. */
const preparing = ref(false)
// the default configuration of a snapshot is dropped when another snapshot was chosen meanwhile
let latestSnapshot = 0
const imageError = ref<string | null>(null)

onMounted(async () => {
  try {
    spec.value = await loadMergedSpec()
  } catch (err) {
    specError.value = `Failed to load diagram spec: ${String(err)}`
  } finally {
    specLoading.value = false
  }
})

/**
 * @param refs - Diagram View Configurations of the settings, by priority.
 * @returns The options of the first one which can be read, and why the previous ones could not.
 */
async function loadSettingsViewConfig(refs: string[]) {
  const errors: string[] = []
  for (const ref of refs) {
    try {
      const { files } = await listDiagramViewConfigs()
      const config = findDiagramViewConfig(files, ref)
      if (!config) throw new Error(`"${ref}" not found`)
      return { options: await loadDiagramViewConfig(config, defaultInteractivity()), errors }
    } catch (err) {
      errors.push(`Diagram View Configuration not applied: ${String(err)}`)
    }
  }
  return { options: undefined, errors }
}

/**
 * Draws a snapshot loaded by the selector.
 *
 * @param snap - Content of the file.
 * @param filename - Name of the file.
 * @param source - Diagram files source holding it; null for an uploaded file.
 * @param hash - Hash of the file, when its diagrams can be cached.
 */
async function onSnapshotLoaded(
  snap: InfraSnapshot,
  filename: string,
  source: string | null,
  hash?: string
) {
  const request = ++latestSnapshot
  preparing.value = false
  try {
    flattenAwsResources(snap) // validate the snapshot shape before accepting it
  } catch (err) {
    snapshot.value = null
    snapshotError.value = `${filename}: ${String(err)}`
    return
  }
  snapshotError.value = null
  // rules are specific to a snapshot: start from the shared view (first load only) or the defaults
  const isShared = shared.snapshot?.name === filename && shared.snapshot.source === source
  const sharedOptions = isShared ? shared.options : undefined
  if (isShared) shared.options = undefined
  // no shared view: start from the Diagram View Configuration of the snapshot, else the default
  // one. It is read before drawing, so that the diagram is not built once without it
  const refs = [
    snapshotViewConfig({ source, name: filename }),
    settings.defaultDiagramViewConfig,
  ].filter((ref): ref is string => !!ref)
  let fromFile: DiagramOptions | undefined
  viewConfigError.value = null
  if (!sharedOptions && refs.length) {
    preparing.value = true
    const loaded = await loadSettingsViewConfig(refs)
    if (request !== latestSnapshot) return
    preparing.value = false
    fromFile = loaded.options
    viewConfigError.value = loaded.errors.join("; ") || null
  }
  options.value = sharedOptions ?? fromFile ?? emptyOptions(defaultInteractivity())
  fileLayout.value = fromFile && layoutKey(fromFile)
  snapshotFile.value = filename
  snapshotSource.value = source
  snapshotHash.value = hash
  snapshot.value = snap
}

/** Download the diagram as a PNG named after the snapshot. */
async function downloadImage() {
  imageError.value = null
  try {
    await canvas.value?.downloadImage(`${snapshot.value?.name ?? "diagram"}.png`)
  } catch (err) {
    imageError.value = `Image export failed: ${String(err)}`
  }
}

/** Copy a link to this view (snapshot and configuration), and put it in the address bar. */
async function copyViewLink() {
  if (!snapshotFile.value || snapshotSource.value === null) return
  const file = { source: snapshotSource.value, name: snapshotFile.value }
  const link = buildShareLink(file, options.value)
  history.replaceState(null, "", link) // bookmarking the page now keeps the view
  try {
    await navigator.clipboard.writeText(link)
    linkCopied.value = true
    setTimeout(() => (linkCopied.value = false), 2000)
  } catch {
    window.prompt("Copy this link", link)
  }
}

/** Configuration each AWS inspection of the snapshot was run with. */
const inspections = computed(() =>
  Object.entries(snapshot.value?.["Amazon Web Services"] ?? {}).map(([key, run]) => {
    const config = (run as { config?: Record<string, unknown> }).config ?? {}
    return {
      key,
      config,
      awsClient: (config.awsClient ?? {}) as Record<string, unknown>,
      filters: (config.filters ?? {}) as Record<string, unknown>,
    }
  })
)

const resourceCount = computed(() =>
  snapshot.value ? flattenAwsResources(snapshot.value).length : 0
)
</script>

<template>
  <div class="app-root">
    <!-- ── Sidebar: always visible, icons only when collapsed ──────────────── -->
    <aside class="app-menu" :class="{ 'is-collapsed': !menuOpen }" aria-label="Menu">
      <a
        class="brand"
        role="button"
        :aria-expanded="menuOpen"
        :title="menuOpen ? 'Collapse the menu' : 'Expand the menu'"
        @click="menuOpen = !menuOpen"
      >
        <img src="/app-icon.svg" width="22" height="22" alt="ginfra" />
        <span v-if="menuOpen" class="label">ginfra</span>
      </a>
      <ul class="menu-list">
        <li v-for="p in pages" :key="p.id">
          <a :class="{ 'is-active': page === p.id }" :title="p.label" @click="page = p.id">
            <MIcon :name="p.icon" /><span v-if="menuOpen" class="label">{{ p.label }}</span>
          </a>
        </li>
      </ul>
    </aside>

    <div class="app-content">
      <!-- ── Navbar ─────────────────────────────────────────────────────────── -->
      <nav
        v-show="page === 'diagram'"
        class="navbar is-dark"
        role="navigation"
        aria-label="main navigation"
      >
        <div class="navbar-brand">
          <a
            role="button"
            class="navbar-burger"
            :class="{ 'is-active': navMenuOpen }"
            aria-label="menu"
            aria-expanded="false"
            @click="navMenuOpen = !navMenuOpen"
          >
            <span aria-hidden="true" /><span aria-hidden="true" /><span aria-hidden="true" />
          </a>
        </div>

        <div class="navbar-menu" :class="{ 'is-active': navMenuOpen }">
          <div class="navbar-start">
            <div class="navbar-item">
              <SnapshotSelector
                :preferred="shared.snapshot"
                @loaded="onSnapshotLoaded"
                @loading="snapshotLoading = $event"
              />
            </div>
            <div class="navbar-item">
              <button
                class="button is-small"
                :disabled="!snapshot || snapshotSource === null"
                :title="
                  snapshotSource === null
                    ? 'Uploaded snapshots cannot be shared: only snapshots known to the application can'
                    : 'Copy a link to this snapshot and view configuration'
                "
                aria-label="Copy a link to this view"
                @click="copyViewLink"
              >
                <MIcon :name="linkCopied ? 'check' : 'link'" />
                <span>{{ linkCopied ? "Link copied" : "Share view" }}</span>
              </button>
            </div>
            <div class="navbar-item">
              <button
                class="button is-small"
                :disabled="!snapshot || !spec"
                title="Download the diagram as an image"
                aria-label="Download the diagram as an image"
                @click="downloadImage"
              >
                <MIcon name="arrow_downward" />
              </button>
            </div>
          </div>
          <div class="navbar-end">
            <div v-if="snapshot" class="navbar-item has-text-weight-semibold">
              {{ snapshot.name }}
            </div>
            <div class="navbar-item">
              <button
                class="button is-small"
                title="Snapshot and inspection configuration"
                aria-label="Snapshot and inspection configuration"
                @click="configOpen = true"
              >
                <MIcon name="biotech" />
              </button>
            </div>
            <div class="navbar-item">
              <button
                class="button is-small"
                :class="{ 'is-link': panelOpen }"
                title="Diagram Configuration"
                aria-label="Diagram Configuration"
                @click="panelOpen = !panelOpen"
              >
                <MIcon name="settings" />
              </button>
            </div>
          </div>
        </div>
      </nav>

      <!-- ── Diagram ────────────────────────────────────────────────────────── -->
      <div class="body-row">
        <SettingsPage v-if="page === 'settings'" />
        <div v-show="page === 'diagram'" class="main-row">
          <div class="diagram-section">
            <DiagramCanvas
              v-if="snapshot && spec"
              ref="canvas"
              :snapshot="snapshot"
              :spec="spec"
              :options="options"
              :snapshot-hash="snapshotHash"
              :file-config="fileConfig"
              @stats="stats = $event"
              @set-entrypoint="options = { ...options, entrypointArn: $event }"
            />
            <div v-else-if="diagramLoading" class="empty-state" role="status">
              <div>
                <div class="spinner" aria-hidden="true" />
                <p>Loading diagram…</p>
              </div>
            </div>
            <div v-else class="empty-state">
              <div>
                <p class="mb-3">No snapshot loaded.</p>
                <code>make inspect REGION=eu-west-1 SERVICES=lambda,sqs TAGS='Env=dev'</code>
              </div>
            </div>
          </div>

          <aside v-if="snapshot && spec && panelOpen" class="side-panel">
            <p class="side-title">Diagram Configuration</p>
            <DiagramOptionsForm
              v-model="options"
              :snapshot="snapshot"
              :stats="stats"
              @file-config="fileLayout = layoutKey($event)"
            />
          </aside>
        </div>
      </div>

      <!-- ── Legend of the custom styles ──────────────────────────────────────── -->
      <DiagramLegend
        v-if="page === 'diagram' && snapshot && spec"
        :rules="options.resourceColors"
        :block-border="options.style?.['--dg-block-border']"
      />

      <!-- ── Configuration popin ────────────────────────────────────────────── -->
      <div class="modal" :class="{ 'is-active': configOpen }">
        <div class="modal-background" @click="configOpen = false" />
        <div class="modal-card">
          <header class="modal-card-head">
            <p class="modal-card-title is-size-5">Snapshot and inspection configuration</p>
            <button class="delete" aria-label="close" @click="configOpen = false" />
          </header>
          <section class="modal-card-body">
            <template v-if="snapshot">
              <table class="table is-narrow is-fullwidth">
                <tbody>
                  <tr>
                    <th>Name</th>
                    <td>{{ snapshot.name }}</td>
                  </tr>
                  <tr>
                    <th>Generated</th>
                    <td>{{ new Date(snapshot.generatedAt).toLocaleString() }}</td>
                  </tr>
                  <tr>
                    <th>Resources</th>
                    <td>{{ resourceCount }}</td>
                  </tr>
                </tbody>
              </table>

              <div v-for="run in inspections" :key="run.key" class="mb-4">
                <p class="heading">Inspection “{{ run.key }}”</p>
                <table class="table is-narrow is-fullwidth">
                  <tbody>
                    <tr v-for="(value, key) in run.awsClient" :key="key">
                      <th>AWS client · {{ key }}</th>
                      <td>{{ value }}</td>
                    </tr>
                    <tr v-for="(value, key) in run.filters" :key="key">
                      <th>Filter · {{ key }}</th>
                      <td>
                        <code>{{ JSON.stringify(value) }}</code>
                      </td>
                    </tr>
                  </tbody>
                </table>
                <details>
                  <summary class="is-size-7">Full configuration</summary>
                  <pre class="is-size-7">{{ JSON.stringify(run.config, null, 2) }}</pre>
                </details>
              </div>
            </template>
          </section>
        </div>
      </div>

      <!-- ── Error notifications ───────────────────────────────────────────── -->
      <div v-if="snapshotError" class="notification is-warning" style="margin: 0; border-radius: 0">
        {{ snapshotError }}
      </div>
      <div v-if="imageError" class="notification is-danger" style="margin: 0; border-radius: 0">
        {{ imageError }}
      </div>
      <div
        v-if="viewConfigError"
        class="notification is-warning"
        style="margin: 0; border-radius: 0"
      >
        {{ viewConfigError }}
      </div>
      <div v-if="specError" class="notification is-danger" style="margin: 0; border-radius: 0">
        {{ specError }}
      </div>
    </div>
  </div>
</template>
