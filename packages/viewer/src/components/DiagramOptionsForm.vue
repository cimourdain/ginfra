<script setup lang="ts">
import { compileRegex, getAwsGraph } from "@ginfra/core"
import { computed, onMounted, ref, watch } from "vue"
import MIcon from "./MIcon.vue"
import { STYLE_TOKENS, defaultColors, toHex } from "../lib/diagram-style"
import {
  CONFIG_HELP,
  DEFAULT_CONFIG,
  LEGACY_DIAGRAM_CONFIGURATION,
  parseAdvancedConfig,
  type ConfigIssue,
} from "../lib/advanced-config"
import { diagramThemes } from "../theme"
import type { InfraSnapshot } from "../types"
import {
  MATCHER_KINDS,
  diagramConfigurationContent,
  diagramConfigurationPath,
  listDiagramConfigurations,
  listWritableDiagramConfigurationLocations,
  loadDiagramConfiguration,
  parseDiagramConfiguration,
  saveDiagramConfiguration,
  updateDiagramConfiguration,
  type DiagramStats,
  type DiagramConfigurationInfo,
  type DiagramOptions,
  type Matcher,
} from "../lib/options"
import { defaultInteractivity } from "../lib/settings"

const props = defineProps<{
  snapshot: InfraSnapshot
  modelValue: DiagramOptions
  stats: DiagramStats
}>()
const emit = defineEmits<{
  (e: "update:modelValue", v: DiagramOptions): void
  /** The options are now those of a configuration file. */
  (e: "file-config", v: DiagramOptions): void
}>()

const resources = computed(() =>
  getAwsGraph(props.snapshot)
    .resources.map((r) => ({ arn: r.arn, label: `${r.name || r.id}  ·  ${r.type as string}` }))
    .sort((a, b) => a.label.localeCompare(b.label))
)

// Mutate a deep copy and emit it, so the canvas watcher always sees a new object.
function update(mutate: (o: DiagramOptions) => void) {
  const next = JSON.parse(JSON.stringify(props.modelValue)) as DiagramOptions
  mutate(next)
  emit("update:modelValue", next)
}

const newMatcher = (): Matcher => ({ kind: "arnPrefix", value: "" })
const placeholder = (m: Matcher) => MATCHER_KINDS.find((k) => k.kind === m.kind)?.placeholder ?? ""
/** Apply options loaded as a whole (Diagram Configuration, reset): the textarea shows their configuration. */
function setDiagramConfiguration(o: DiagramOptions, legacyText = LEGACY_DIAGRAM_CONFIGURATION) {
  configDraft.value = o.config ?? legacyText
  configErrors.value = []
  configWarnings.value = []
  configApplied.value = false
  emit("update:modelValue", o)
}

// ── Advanced configuration (YAML) ────────────────────────────────────────────
// Basic mode (the sections below) is not implemented yet: the mode is fixed to "advanced".
const mode = ref<"basic" | "advanced">("advanced")
const configDraft = ref(props.modelValue.config ?? DEFAULT_CONFIG)
const configErrors = ref<ConfigIssue[]>([])
const configWarnings = ref<ConfigIssue[]>([])
const configApplied = ref(false)

const configInput = ref<HTMLTextAreaElement | null>(null)

/**
 * Inserts a group key at the cursor of the configuration text (replacing any selection), when the
 * cursor is in it. The click must not move the focus, hence `mousedown.prevent` on the keys.
 */
function insertGroupKey(key: string) {
  if (!configInput.value || document.activeElement !== configInput.value) return
  // unlike setting the value, it keeps the undo history of the textarea
  document.execCommand("insertText", false, key)
}

/** Empty the configuration text only: the diagram changes on the next Apply. */
function resetConfigDraft() {
  configDraft.value = ""
  configErrors.value = []
  configWarnings.value = []
  configApplied.value = false
}

// A new applied configuration (default diagram configuration, share link…) replaces the text being edited
watch(
  () => props.modelValue.config,
  (config) => {
    // our own Apply (the text is already the configuration): keep its messages
    if (config === configDraft.value) return
    // options without configuration (saved before it) are handled by setDiagramConfiguration
    if (config !== undefined) configDraft.value = config
    configErrors.value = []
    configWarnings.value = []
    configApplied.value = false
  }
)

const helpTabs = [
  { id: "keys", label: "Group Keys" },
  { id: "spec", label: "Spec" },
] as const
const helpTab = ref<(typeof helpTabs)[number]["id"]>("keys")

const autoGroupsEnabled = computed(() => props.modelValue.groupRemainingByService)

/** Validate the text; the diagram is only updated when it has no error. */
function applyConfig() {
  const result = parseAdvancedConfig(configDraft.value, {
    resources: getAwsGraph(props.snapshot).resources,
    themes: diagramThemes.map((t) => t.id),
    color: (v) => (CSS.supports("color", v) ? toHex(v) : null),
  })
  configErrors.value = result.errors
  configWarnings.value = result.warnings
  configApplied.value = false
  if (!result.options) return
  // interactivity is not part of the configuration text: keep the current settings
  const { linksOnClick, showDefinitionOnClick } = props.modelValue
  emit("update:modelValue", { ...result.options, linksOnClick, showDefinitionOnClick })
  configApplied.value = true
}

// ── Style (diagram palette) ──────────────────────────────────────────────────
const styleGroups = ["Canvas", "Groups", "Resources", "Links"] as const
const colorOf = (token: string) => props.modelValue.style?.[token] ?? defaultColors()[token]
const setColor = (token: string, value: string | null) =>
  update((o) => {
    o.style = { ...o.style }
    if (value === null || value.toLowerCase() === defaultColors()[token]) delete o.style[token]
    else o.style[token] = value
  })

// Custom resource colours: a colour left empty uses the default one
const colorFields = [
  { key: "background", label: "Background", token: "--dg-block-bg" },
  { key: "border", label: "Border", token: "--dg-block-border" },
  { key: "text", label: "Text", token: "--dg-block-text" },
] as const
const newColorRule = () => ({ attribute: "", regex: "" })
const regexInvalid = (source: string) => !!source && compileRegex(source) === null

// ── Diagram Configurations ──────────────────────────────────────────────
const diagramConfigurations = ref<DiagramConfigurationInfo[]>([])
/** Paths of the configurations chosen in the lists. */
const loadPath = ref("")
const updatePath = ref("")
const diagramConfigurationMsg = ref<{ text: string; error: boolean } | null>(null)
const diagramConfigurationPanel = ref<"load" | "save" | null>(null)
const saveName = ref("")
const saveMode = ref<"new" | "update" | "download">("new")
/** Locations where a new configuration can be saved; none = download only. */
const writableLocations = ref<string[]>([])
/** Location of the new configuration. */
const saveLocation = ref("")

const writableConfigs = computed(() => diagramConfigurations.value.filter((c) => c.writable))
const findByPath = (path: string) =>
  diagramConfigurations.value.find((c) => diagramConfigurationPath(c) === path)
/** The location is only named when the configurations come from several ones. */
const severalLocations = computed(
  () => new Set(diagramConfigurations.value.map((c) => c.source)).size > 1
)
const optionLabel = (c: DiagramConfigurationInfo) =>
  severalLocations.value ? `${c.name} — ${c.source}` : c.name

const say = (text: string, error = false) => (diagramConfigurationMsg.value = { text, error })
const togglePanel = (p: "load" | "save") => {
  diagramConfigurationPanel.value = diagramConfigurationPanel.value === p ? null : p
  diagramConfigurationMsg.value = null
  if (diagramConfigurationPanel.value) refreshDiagramConfigurations() // some may have been deleted in the settings
}

async function refreshDiagramConfigurations() {
  try {
    const [{ files, errors }, locations] = await Promise.all([
      listDiagramConfigurations(),
      listWritableDiagramConfigurationLocations(),
    ])
    diagramConfigurations.value = files
    writableLocations.value = locations
    // with several locations the user chooses one
    if (!locations.includes(saveLocation.value))
      saveLocation.value = locations.length === 1 ? locations[0] : ""
    if (!locations.length) saveMode.value = "download"
    if (errors.length) say(errors.map((e) => e.error).join("; "), true)
    if (!findByPath(loadPath.value))
      loadPath.value = files[0] ? diagramConfigurationPath(files[0]) : ""
    if (!files.length && diagramConfigurationPanel.value === "load")
      diagramConfigurationPanel.value = null
  } catch (err) {
    say(String(err), true)
  }
}
onMounted(refreshDiagramConfigurations)

async function applyDiagramConfiguration() {
  const config = findByPath(loadPath.value)
  if (!config) return
  try {
    const loaded = await loadDiagramConfiguration(config, defaultInteractivity())
    setDiagramConfiguration(loaded)
    emit("file-config", loaded)
    say("Diagram Configuration loaded")
  } catch (err) {
    say(String(err), true)
  }
}

async function onUpload(evt: Event) {
  const input = evt.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = "" // allow loading the same file again
  if (!file) return
  try {
    const loaded = parseDiagramConfiguration(JSON.parse(await file.text()), defaultInteractivity())
    setDiagramConfiguration(loaded)
    emit("file-config", loaded)
    say(`Loaded ${file.name}`)
  } catch {
    say("Invalid Diagram Configuration file (JSON expected)", true)
  }
}

/** `20261203-142530`: local date and time, sortable, valid in a file name. */
const timestamp = () => {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
}

function download() {
  const base = `${timestamp()}-aws-diagram-config`
  const blob = new Blob(
    [JSON.stringify(diagramConfigurationContent(base, props.modelValue), null, 2)],
    {
      type: "application/json",
    }
  )
  const a = document.createElement("a")
  a.href = URL.createObjectURL(blob)
  a.download = `${base}.json`
  a.click()
  URL.revokeObjectURL(a.href)
  say(`Downloaded ${base}.json`)
}

async function save() {
  try {
    if (saveMode.value === "download") return download()
    if (saveMode.value === "new") {
      const name = saveName.value.trim()
      if (!name) return say("Enter a name", true)
      if (!saveLocation.value) return say("Choose where to save it", true)
      await saveDiagramConfiguration(name, props.modelValue, saveLocation.value)
      saveName.value = ""
      say("Diagram Configuration created")
    } else {
      const target = findByPath(updatePath.value)
      if (!target) return say("Choose the Diagram Configuration to update", true)
      await updateDiagramConfiguration(target, props.modelValue)
      say(`Diagram Configuration "${target.name}" updated`)
    }
    emit("file-config", props.modelValue)
    await refreshDiagramConfigurations()
  } catch (err) {
    say(String(err), true)
  }
}
</script>

<template>
  <div class="options">
    <div class="is-flex is-align-items-center" style="gap: 6px; flex-wrap: wrap">
      <span class="tag is-info is-light">{{ stats.drawn }} drawn</span>
      <span v-if="stats.excluded" class="tag is-danger is-light">
        {{ stats.excluded }} excluded
      </span>
      <span v-if="stats.collapsed" class="tag is-warning is-light">
        {{ stats.collapsed }} collapsed
      </span>
    </div>

    <!-- Interactivity -->
    <div class="panel-section">
      <p class="heading">Interactivity</p>
      <label class="checkbox is-size-7" style="display: block">
        <input
          type="checkbox"
          :checked="modelValue.linksOnClick"
          @change="update((o) => (o.linksOnClick = ($event.target as HTMLInputElement).checked))"
        />
        Only display links on click on a resource
      </label>
      <p class="hint">
        Enabled: only the links from and to the clicked resource are drawn. Disabled: all the links
        are drawn.
      </p>
      <label class="checkbox is-size-7" style="display: block">
        <input
          type="checkbox"
          :checked="modelValue.showDefinitionOnClick"
          @change="
            update((o) => (o.showDefinitionOnClick = ($event.target as HTMLInputElement).checked))
          "
        />
        Show the resource definition on click
      </label>
      <p class="hint">
        Enabled: clicking a resource opens its definition (JSON) below the diagram.
      </p>
    </div>

    <!-- Configuration mode -->
    <div>
      <p class="heading">Configuration mode</p>
      <div class="buttons has-addons are-small mb-2">
        <button class="button" disabled title="Not available yet">Basic</button>
        <button
          class="button"
          :class="{ 'is-link is-selected': mode === 'advanced' }"
          @click="mode = 'advanced'"
        >
          Advanced
        </button>
      </div>

      <div v-if="mode === 'advanced'" class="advanced">
        <div class="row" style="margin-bottom: 4px">
          <span class="heading" style="margin: 0">Format</span>
          <div class="select is-small">
            <select value="yaml" aria-label="Configuration format">
              <option value="yaml">YAML</option>
              <option value="json" disabled>JSON (not available yet)</option>
            </select>
          </div>
        </div>
        <textarea
          ref="configInput"
          v-model="configDraft"
          class="textarea is-small config-text"
          :class="{ 'is-danger': configErrors.length }"
          rows="16"
          spellcheck="false"
          aria-label="Diagram configuration"
        />
        <div class="row mt-2">
          <button class="button is-small is-link" @click="applyConfig">Apply</button>
          <button
            class="button is-small"
            title="Empty the configuration text (applied on next Apply)"
            @click="resetConfigDraft"
          >
            <MIcon name="cleaning_services" />
            <span>Reset</span>
          </button>
          <span v-if="configApplied" class="is-size-7 has-text-success">Configuration applied</span>
        </div>

        <!-- Diagram Configurations -->
        <div class="buttons are-small mt-2 mb-0">
          <button
            v-if="diagramConfigurations.length"
            class="button"
            :class="{ 'is-link': diagramConfigurationPanel === 'load' }"
            title="Load a Diagram Configuration"
            @click="togglePanel('load')"
          >
            <MIcon name="menu_book" />
            <span>Load</span>
          </button>
          <button
            class="button"
            :class="{ 'is-link': diagramConfigurationPanel === 'save' }"
            title="Save the current configuration"
            @click="togglePanel('save')"
          >
            <MIcon name="save" />
            <span>Save</span>
          </button>
        </div>

        <div v-if="diagramConfigurationPanel === 'load'" class="diagram-configuration-box">
          <div class="row">
            <div class="select is-small" style="flex: 1">
              <select
                v-model="loadPath"
                style="width: 100%"
                aria-label="Diagram Configuration to load"
                :title="findByPath(loadPath)?.description"
              >
                <option
                  v-for="c in diagramConfigurations"
                  :key="diagramConfigurationPath(c)"
                  :value="diagramConfigurationPath(c)"
                >
                  {{ optionLabel(c) }}
                </option>
              </select>
            </div>
            <button
              class="button is-small is-link"
              :disabled="!loadPath"
              @click="applyDiagramConfiguration"
            >
              Apply
            </button>
          </div>
          <label class="button is-small" style="cursor: pointer">
            <MIcon name="folder_open" />
            <span>Upload a local file…</span>
            <input type="file" accept=".json" style="display: none" @change="onUpload" />
          </label>
        </div>

        <div v-if="diagramConfigurationPanel === 'save'" class="diagram-configuration-box">
          <template v-if="writableLocations.length">
            <label class="radio is-size-7">
              <input v-model="saveMode" type="radio" value="new" /> Create new
            </label>
            <input
              v-if="saveMode === 'new'"
              v-model="saveName"
              class="input is-small"
              placeholder="Diagram Configuration name"
              @keyup.enter="save"
            />
            <template v-if="saveMode === 'new'">
              <input
                v-if="writableLocations.length === 1"
                :value="saveLocation"
                class="input is-small"
                aria-label="Save location"
                title="The only writable location"
                readonly
                disabled
              />
              <div v-else class="select is-small">
                <select v-model="saveLocation" style="width: 100%" aria-label="Save location">
                  <option value="" disabled>Choose a location…</option>
                  <option v-for="l in writableLocations" :key="l" :value="l">{{ l }}</option>
                </select>
              </div>
            </template>
            <label class="radio is-size-7">
              <input
                v-model="saveMode"
                type="radio"
                value="update"
                :disabled="!writableConfigs.length"
              />
              Update existing
            </label>
            <div v-if="saveMode === 'update'" class="select is-small">
              <select
                v-model="updatePath"
                style="width: 100%"
                aria-label="Diagram Configuration to update"
              >
                <option value="" disabled>Choose one…</option>
                <option
                  v-for="c in writableConfigs"
                  :key="diagramConfigurationPath(c)"
                  :value="diagramConfigurationPath(c)"
                >
                  {{ optionLabel(c) }}
                </option>
              </select>
            </div>
          </template>
          <p v-else class="hint">
            No location is writable: the configuration can only be downloaded.
          </p>
          <label class="radio is-size-7">
            <input v-model="saveMode" type="radio" value="download" /> Download
            <span class="has-text-grey">(&lt;datetime&gt;-aws-diagram-config.json)</span>
          </label>
          <button class="button is-small is-link" @click="save">
            {{ saveMode === "download" ? "Download" : "Save" }}
          </button>
        </div>

        <p
          v-if="diagramConfigurationMsg"
          class="is-size-7 mt-1"
          :class="diagramConfigurationMsg.error ? 'has-text-danger' : 'has-text-success'"
        >
          {{ diagramConfigurationMsg.text }}
        </p>

        <div v-if="configErrors.length" class="notice has-text-danger">
          <p class="heading has-text-danger">
            {{ configErrors.length }} error{{ configErrors.length > 1 ? "s" : "" }} — nothing
            applied
          </p>
          <ul>
            <li v-for="(e, i) in configErrors" :key="i">
              <code>{{ e.path }}</code> {{ e.message }}
            </li>
          </ul>
        </div>
        <div v-if="configWarnings.length" class="notice has-text-warning-dark">
          <ul>
            <li v-for="(w, i) in configWarnings" :key="i">
              <code>{{ w.path }}</code> {{ w.message }}
            </li>
          </ul>
        </div>

        <section class="help-section">
          <p class="heading">Help</p>
          <div class="tabs is-small mb-2">
            <ul role="tablist">
              <li v-for="t in helpTabs" :key="t.id" :class="{ 'is-active': helpTab === t.id }">
                <a role="tab" :aria-selected="helpTab === t.id" @click="helpTab = t.id">
                  {{ t.label }}
                </a>
              </li>
            </ul>
          </div>
          <div v-if="helpTab === 'keys'" class="sec-body" role="tabpanel">
            <template v-if="autoGroupsEnabled">
              <p class="hint" style="margin-top: 0">
                Generated by <code>diagram.auto-group-resources</code>; use them in the
                <code>layout</code> columns. A service key can also be a <code>parent</code>, or be
                named under <code>groups</code> to set its <code>parent</code>. Click one to insert
                it at the cursor of the configuration:
              </p>
              <p class="chips">
                <button
                  v-for="k in stats.autoGroupKeys"
                  :key="k"
                  type="button"
                  class="chip is-insertable"
                  title="Insert at the cursor of the configuration"
                  @mousedown.prevent
                  @click="insertGroupKey(k)"
                >
                  {{ k }}
                </button>
                <span v-if="!stats.autoGroupKeys.length" class="hint">none drawn</span>
              </p>
            </template>
            <p v-else class="hint" style="margin-top: 0">
              Auto-grouping is off: the resources in no group share the key
              <button
                type="button"
                class="chip is-insertable"
                title="Insert at the cursor of the configuration"
                @mousedown.prevent
                @click="insertGroupKey('ungrouped')"
              >
                ungrouped
              </button>
            </p>
          </div>
          <div v-else class="sec-body" role="tabpanel">
            <pre class="spec">{{ CONFIG_HELP }}</pre>
            <p class="hint">
              Filters of a list are cumulative: a resource must match ALL of them. An
              <code>attribute</code> is a path on the resource (<code>arn</code>, <code>name</code>,
              <code>metadata.tag.&lt;key&gt;</code>, <code>attribute.&lt;name&gt;</code>); the
              <code>regex</code> is searched in its value. A <code>layout</code> column is a group
              or a nested table; groups missing from it are added below. Colours are any CSS colour.
              Accounts and regions are groups too, built from the resources: they cannot be defined.
            </p>
          </div>
        </section>
      </div>
    </div>

    <div v-if="mode === 'basic'" class="body">
      <!-- Entrypoint -->
      <details class="sec">
        <summary>Entrypoint</summary>
        <div class="sec-body">
          <div class="select is-small is-fullwidth">
            <select
              :value="modelValue.entrypointArn"
              @change="
                update((o) => (o.entrypointArn = ($event.target as HTMLSelectElement).value))
              "
            >
              <option value="">Default: snapshot root (account)</option>
              <option v-for="r in resources" :key="r.arn" :value="r.arn">{{ r.label }}</option>
            </select>
          </div>
          <p class="heading mt-2">Inspection depth</p>
          <input
            class="input is-small"
            style="width: 120px"
            type="number"
            min="0"
            placeholder="∞"
            :value="modelValue.inspectionDepth"
            @input="
              update(
                (o) =>
                  (o.inspectionDepth = ($event.target as HTMLInputElement).value
                    ? Math.max(0, Math.floor(Number(($event.target as HTMLInputElement).value)))
                    : undefined)
              )
            "
          />
          <p class="hint">
            Only resources linked to the entrypoint are drawn, up to this many relationships away
            (empty = no limit).
          </p>
        </div>
      </details>

      <!-- Exclusions -->
      <details class="sec">
        <summary>Exclude (stops the traversal)</summary>
        <div class="sec-body">
          <div v-for="(m, i) in modelValue.exclusions" :key="i" class="row">
            <div class="select is-small">
              <select
                :value="m.kind"
                @change="
                  update(
                    (o) =>
                      (o.exclusions[i].kind = ($event.target as HTMLSelectElement).value as never)
                  )
                "
              >
                <option v-for="k in MATCHER_KINDS" :key="k.kind" :value="k.kind">
                  {{ k.label }}
                </option>
              </select>
            </div>
            <input
              class="input is-small"
              :value="m.value"
              :placeholder="placeholder(m)"
              @input="
                update((o) => (o.exclusions[i].value = ($event.target as HTMLInputElement).value))
              "
            />
            <button
              class="delete"
              aria-label="remove"
              @click="update((o) => o.exclusions.splice(i, 1))"
            />
          </div>
          <button class="button is-small" @click="update((o) => o.exclusions.push(newMatcher()))">
            <MIcon name="add" /><span>Exclusion</span>
          </button>
        </div>
      </details>

      <!-- Grouping -->
      <details class="sec">
        <summary>Grouping</summary>
        <div class="sec-body">
          <label class="checkbox is-size-7 mb-2" style="display: block">
            <input
              type="checkbox"
              :checked="modelValue.groupRemainingByService"
              @change="
                update(
                  (o) => (o.groupRemainingByService = ($event.target as HTMLInputElement).checked)
                )
              "
            />
            Group the remaining resources by service
          </label>
          <div v-for="(g, i) in modelValue.groups" :key="i" class="row">
            <input
              class="input is-small"
              style="width: 120px"
              :value="g.name"
              placeholder="group name"
              @input="update((o) => (o.groups[i].name = ($event.target as HTMLInputElement).value))"
            />
            <div class="select is-small" title="Layout of the blocks inside the group">
              <select
                :value="g.direction"
                @change="
                  update(
                    (o) =>
                      (o.groups[i].direction = ($event.target as HTMLSelectElement).value as never)
                  )
                "
              >
                <option value="row">→ row</option>
                <option value="column">↓ column</option>
              </select>
            </div>
            <input
              class="input is-small"
              style="width: 56px; flex: none; min-width: 0"
              type="number"
              min="1"
              :value="g.columns"
              placeholder="cols"
              title="Number of columns (empty = automatic)"
              @input="
                update(
                  (o) =>
                    (o.groups[i].columns =
                      Number(($event.target as HTMLInputElement).value) || undefined)
                )
              "
            />
            <div class="select is-small">
              <select
                :value="g.matcher.kind"
                @change="
                  update(
                    (o) =>
                      (o.groups[i].matcher.kind = ($event.target as HTMLSelectElement)
                        .value as never)
                  )
                "
              >
                <option v-for="k in MATCHER_KINDS" :key="k.kind" :value="k.kind">
                  {{ k.label }}
                </option>
              </select>
            </div>
            <input
              class="input is-small"
              :value="g.matcher.value"
              :placeholder="placeholder(g.matcher)"
              @input="
                update(
                  (o) => (o.groups[i].matcher.value = ($event.target as HTMLInputElement).value)
                )
              "
            />
            <button
              class="delete"
              aria-label="remove"
              @click="update((o) => o.groups.splice(i, 1))"
            />
          </div>
          <button
            class="button is-small"
            @click="
              update((o) => o.groups.push({ name: '', direction: 'row', matcher: newMatcher() }))
            "
          >
            <MIcon name="add" /><span>Group</span>
          </button>
          <p class="hint">
            Comma-separated values are alternatives. First matching group wins. Resources matching
            no group are grouped by service (or share one "Ungrouped" group when the box is
            unchecked).
          </p>
        </div>
      </details>

      <!-- Collapsing -->
      <details class="sec">
        <summary>Collapsing (members merged into root)</summary>
        <div class="sec-body">
          <div v-for="(c, i) in modelValue.collapses" :key="i" class="row">
            <template v-for="part in ['root', 'members'] as const" :key="part">
              <span class="part">{{ part }}</span>
              <div class="select is-small">
                <select
                  :value="c[part].kind"
                  @change="
                    update(
                      (o) =>
                        (o.collapses[i][part].kind = ($event.target as HTMLSelectElement)
                          .value as never)
                    )
                  "
                >
                  <option v-for="k in MATCHER_KINDS" :key="k.kind" :value="k.kind">
                    {{ k.label }}
                  </option>
                </select>
              </div>
              <input
                class="input is-small"
                :value="c[part].value"
                :placeholder="placeholder(c[part])"
                @input="
                  update(
                    (o) => (o.collapses[i][part].value = ($event.target as HTMLInputElement).value)
                  )
                "
              />
            </template>
            <button
              class="delete"
              aria-label="remove"
              @click="update((o) => o.collapses.splice(i, 1))"
            />
          </div>
          <button
            class="button is-small"
            @click="update((o) => o.collapses.push({ root: newMatcher(), members: newMatcher() }))"
          >
            <MIcon name="add" /><span>Collapse rule</span>
          </button>
          <p class="hint">Members are group descendants of the root; their links move to it.</p>
        </div>
      </details>

      <!-- Style -->
      <details class="sec">
        <summary>Style</summary>
        <div class="sec-body">
          <div v-for="g in styleGroups" :key="g" class="mb-2">
            <p class="heading">{{ g }}</p>
            <div v-for="t in STYLE_TOKENS.filter((x) => x.group === g)" :key="t.token" class="row">
              <input
                type="color"
                class="swatch"
                :value="colorOf(t.token)"
                :aria-label="t.label"
                @input="setColor(t.token, ($event.target as HTMLInputElement).value)"
              />
              <span class="is-size-7" style="flex: 1">{{ t.label }}</span>
              <code class="is-size-7">{{ colorOf(t.token) }}</code>
              <button
                class="button is-small"
                :disabled="!modelValue.style?.[t.token]"
                title="Back to the theme colour"
                @click="setColor(t.token, null)"
              >
                <MIcon name="undo" />
              </button>
            </div>
          </div>
          <p class="heading mt-3">Custom resource colours</p>
          <div v-for="(rule, i) in modelValue.resourceColors" :key="i" class="rule">
            <div class="row">
              <input
                class="input is-small"
                :value="rule.attribute"
                placeholder="attribute: name, arn, metadata.tags.application"
                @input="
                  update(
                    (o) =>
                      (o.resourceColors[i].attribute = ($event.target as HTMLInputElement).value)
                  )
                "
              />
              <input
                class="input is-small"
                :class="{ 'is-danger': regexInvalid(rule.regex) }"
                :value="rule.regex"
                placeholder="regex: ^acme or dev|preview"
                @input="
                  update(
                    (o) => (o.resourceColors[i].regex = ($event.target as HTMLInputElement).value)
                  )
                "
              />
              <button
                class="delete"
                aria-label="remove"
                @click="update((o) => o.resourceColors.splice(i, 1))"
              />
            </div>
            <div class="row">
              <div v-for="f in colorFields" :key="f.key" class="color-field">
                <span class="is-size-7">{{ f.label }}</span>
                <template v-if="rule[f.key]">
                  <input
                    type="color"
                    class="swatch"
                    :value="rule[f.key]"
                    :aria-label="`${f.label} colour of rule ${i + 1}`"
                    @input="
                      update(
                        (o) =>
                          (o.resourceColors[i][f.key] = ($event.target as HTMLInputElement).value)
                      )
                    "
                  />
                  <button
                    class="button is-small"
                    title="Back to the default colour"
                    @click="update((o) => delete o.resourceColors[i][f.key])"
                  >
                    <MIcon name="undo" />
                  </button>
                </template>
                <button
                  v-else
                  class="button is-small"
                  title="Set a custom colour"
                  @click="update((o) => (o.resourceColors[i][f.key] = defaultColors()[f.token]))"
                >
                  default
                </button>
              </div>
            </div>
          </div>
          <button
            class="button is-small mb-3"
            @click="update((o) => o.resourceColors.push(newColorRule()))"
          >
            <MIcon name="add" /><span>Colour rule</span>
          </button>
          <p class="hint mb-3">
            Resources whose attribute value matches the regex get these colours (empty = default).
            The attribute is a path on the resource, then on its attributes. Rules apply in order.
          </p>

          <button
            class="button is-small"
            :disabled="!Object.keys(modelValue.style ?? {}).length"
            @click="update((o) => (o.style = {}))"
          >
            <MIcon name="format_color_reset" />
            <span>Reset colours</span>
          </button>
          <p class="hint">
            Group titles switch automatically between the two title colours, whichever reads best on
            the group colour. Blocks keep their AWS service border colour unless you pick a block
            border colour, which then applies to every block.
          </p>
        </div>
      </details>

      <!-- Links -->
      <details class="sec">
        <summary>Links</summary>
        <div class="sec-body">
          <label class="checkbox is-size-7" style="display: block">
            <input
              type="checkbox"
              :checked="modelValue.linksOverlap"
              @change="
                update((o) => (o.linksOverlap = ($event.target as HTMLInputElement).checked))
              "
            />
            Links can overlap other resources
          </label>
          <p class="hint">
            When links cannot overlap they are drawn as broken lines going around the resources.
          </p>
        </div>
      </details>

      <!-- Arrangement -->
      <details class="sec">
        <summary>Arrangement (inside each region)</summary>
        <div class="sec-body">
          <div v-for="(line, i) in modelValue.arrangement" :key="i" class="row">
            <span class="part">line {{ i + 1 }}</span>
            <input
              class="input is-small"
              :value="line.join(', ')"
              placeholder="ROUTE53, CLOUDFRONT (press Enter to apply)"
              @change="
                update(
                  (o) =>
                    (o.arrangement[i] = ($event.target as HTMLInputElement).value
                      .split(',')
                      .map((n) => n.trim())
                      .filter(Boolean))
                )
              "
            />
            <button
              class="button is-small"
              :disabled="i === 0"
              title="Move up"
              @click="
                update((o) =>
                  o.arrangement.splice(i - 1, 2, o.arrangement[i], o.arrangement[i - 1])
                )
              "
            >
              <MIcon name="arrow_upward" />
            </button>
            <button
              class="button is-small"
              :disabled="i === modelValue.arrangement.length - 1"
              title="Move down"
              @click="
                update((o) => o.arrangement.splice(i, 2, o.arrangement[i + 1], o.arrangement[i]))
              "
            >
              <MIcon name="arrow_downward" />
            </button>
            <button
              class="delete"
              aria-label="remove"
              @click="update((o) => o.arrangement.splice(i, 1))"
            />
          </div>
          <button class="button is-small" @click="update((o) => o.arrangement.push([]))">
            <MIcon name="add" /><span>Line</span>
          </button>
          <p class="hint">
            Lines go top to bottom, the groups of a line left to right. Groups not listed are added
            below, one per line.
            <template v-if="stats.groups.length">
              Available: <code v-for="g in stats.groups" :key="g" class="chip">{{ g }}</code>
            </template>
          </p>
        </div>
      </details>
    </div>
  </div>
</template>

<style scoped>
.options {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.panel-section {
  padding-bottom: 10px;
  border-bottom: 1px solid var(--c-border);
}
.diagram-configuration-box {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px;
  background: var(--c-bg-app);
  border: 1px solid var(--c-border);
  border-radius: var(--radius);
}
.help-section {
  margin-top: 12px;
}
.advanced {
  display: flex;
  flex-direction: column;
}
.config-text {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px;
  line-height: 1.4;
  white-space: pre;
  overflow: auto;
  resize: vertical;
}
.notice {
  margin-top: 8px;
  padding: 8px;
  font-size: 11px;
  border: 1px solid var(--c-border);
  border-radius: var(--radius);
}
.notice ul {
  padding-left: 14px;
  list-style: disc;
}
.spec {
  padding: 8px;
  font-size: 10px;
  line-height: 1.35;
  overflow: auto;
  background: var(--c-bg-app);
  color: var(--c-text);
  border: 1px solid var(--c-border);
  border-radius: var(--radius);
}
.body {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.sec {
  border-bottom: 1px solid var(--c-border);
}
.sec > summary {
  cursor: pointer;
  padding: 8px 0;
  font-size: 11px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--c-text);
  user-select: none;
}
.sec-body {
  padding: 4px 0 12px;
}
.heading {
  font-size: 10px;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--c-text-muted);
  margin-bottom: 4px;
}
.row {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 6px;
  flex-wrap: wrap;
}
.row .input {
  flex: 1;
  min-width: 120px;
}
.part {
  font-size: 10px;
  color: var(--c-text-muted);
  width: 52px;
}
.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.chip {
  margin-right: 4px;
  padding: 0 4px;
  font-size: 10px;
}
.chip.is-insertable {
  border: 1px solid var(--c-border);
  border-radius: var(--radius);
  background: var(--c-bg-raised);
  color: var(--c-text);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  line-height: 1.6;
  cursor: pointer;
}
.chip.is-insertable:hover {
  border-color: var(--c-accent);
}
.rule {
  padding: 8px;
  margin-bottom: 8px;
  border: 1px solid var(--c-border);
  border-radius: var(--radius);
}
.color-field {
  display: flex;
  align-items: center;
  gap: 4px;
}
.swatch {
  width: 32px;
  height: 26px;
  padding: 0;
  border: 1px solid var(--c-border);
  border-radius: 4px;
  background: none;
  cursor: pointer;
}
.hint {
  font-size: 11px;
  color: var(--c-text-muted);
  margin-top: 4px;
}
</style>
