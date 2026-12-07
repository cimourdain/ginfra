<script setup lang="ts">
import { onMounted, ref } from "vue"
import { Logger } from "@ginfra/core"
import MIcon from "./MIcon.vue"
import { applyTheme, diagramThemes, themes } from "../theme"
import { forgetDefaultPreset, settings } from "../lib/settings"
import { deletePreset, listPresets, type PresetInfo } from "../lib/options"

const fileLogger = new Logger("components/SettingsPage")

const tabs = [
  { id: "general", label: "General" },
  { id: "diagram", label: "Diagram" },
  { id: "import-export", label: "Import/Export" },
] as const
const tab = ref<(typeof tabs)[number]["id"]>("general")

// ── General: application theme (applied as soon as it is selected) ─────────────
const appTheme = ref(document.documentElement.dataset.theme ?? themes[0].id)
const onAppTheme = () => applyTheme(appTheme.value)

// ── General: diagram files source (set on the server, read-only here) ─────────
const diagramFilesSources = ref<string[] | null>(null) // null until loaded
const diagramFilesSourceUnknown = ref(false)

/** Tag of a source: an `s3://` path, a local folder, or another (unsupported) URL scheme. */
function sourceKind(source: string) {
  if (source.startsWith("s3://")) return { label: "S3", style: "is-warning" }
  if (source.includes("://")) return { label: "Unsupported", style: "is-danger" }
  return { label: "Local", style: "is-info" }
}

/** Load the configured diagram files source(s) from the server. */
async function loadDiagramFilesSource() {
  fileLogger.debug("Loading the diagram files source")
  try {
    const res = await fetch("/diagram-files/sources")
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const { sources } = (await res.json()) as { sources?: unknown }
    if (!Array.isArray(sources)) throw new Error("Unexpected response")
    diagramFilesSources.value = sources.map(String)
  } catch (err) {
    fileLogger.warn("Could not load the diagram files source", { err })
    diagramFilesSourceUnknown.value = true
  }
}
onMounted(loadDiagramFilesSource)

// ── Diagram: configuration presets ────────────────────────────────────────────
const presets = ref<PresetInfo[]>([])
const message = ref<{ text: string; error: boolean } | null>(null)

async function refresh() {
  try {
    presets.value = await listPresets()
    // the default preset may have been removed from outside the application
    if (settings.defaultPreset && !presets.value.some((p) => p.file === settings.defaultPreset)) {
      forgetDefaultPreset()
    }
  } catch (err) {
    message.value = { text: String(err), error: true }
  }
}
onMounted(refresh)

async function remove(p: PresetInfo) {
  if (!window.confirm(`Delete the preset "${p.name}"?`)) return
  try {
    await deletePreset(p.file)
    message.value = { text: `Preset "${p.name}" deleted`, error: false }
    await refresh()
  } catch (err) {
    message.value = { text: String(err), error: true }
  }
}
</script>

<template>
  <div class="settings">
    <h1 class="title is-5">Settings</h1>
    <div class="tabs">
      <ul>
        <li v-for="t in tabs" :key="t.id" :class="{ 'is-active': tab === t.id }">
          <a @click="tab = t.id">{{ t.label }}</a>
        </li>
      </ul>
    </div>

    <!-- General -->
    <template v-if="tab === 'general'">
      <section>
        <h2 class="heading">Theme</h2>
        <div class="select is-small">
          <select v-model="appTheme" aria-label="Application theme" @change="onAppTheme">
            <option v-for="t in themes" :key="t.id" :value="t.id">{{ t.label }}</option>
          </select>
        </div>
        <p class="hint">Applied immediately.</p>
      </section>

      <section>
        <h2 class="heading">Diagram files source</h2>
        <p v-if="diagramFilesSourceUnknown" class="is-size-7 has-text-danger">
          The diagram files source is unknown: the viewer server did not return it.
        </p>
        <p v-else-if="diagramFilesSources === null" class="hint">Loading…</p>
        <ul v-else class="sources" aria-label="Diagram files sources">
          <li v-for="(source, i) in diagramFilesSources" :key="i">
            <span class="tag is-light" :class="sourceKind(source).style">
              {{ sourceKind(source).label }}
            </span>
            <code>{{ source }}</code>
          </li>
        </ul>
        <p class="hint">
          Set with <code>DIAGRAM_FILES_ALLOWED_SOURCES</code> in <code>.env</code>, read when the
          viewer starts.
        </p>
      </section>
    </template>

    <!-- Diagram -->
    <template v-if="tab === 'diagram'">
      <section>
        <h2 class="heading">Default theme</h2>
        <div class="select is-small">
          <select v-model="settings.diagramTheme" aria-label="Default diagram theme">
            <option v-for="t in diagramThemes" :key="t.id" :value="t.id">{{ t.label }}</option>
          </select>
        </div>
        <p class="hint">
          Used when the diagram configuration does not set <code>diagram.theme</code>, or sets an
          unknown one.
        </p>
      </section>

      <section>
        <h2 class="heading">Configuration</h2>
        <table v-if="presets.length" class="table is-narrow is-fullwidth">
          <thead>
            <tr>
              <th>Preset</th>
              <th>Description</th>
              <th />
            </tr>
          </thead>
          <tbody>
            <tr v-for="p in presets" :key="p.file">
              <td>
                {{ p.name }}
                <span v-if="settings.defaultPreset === p.file" class="tag is-info is-light ml-1">
                  default
                </span>
              </td>
              <td class="is-size-7">{{ p.description }}</td>
              <td class="has-text-right" style="white-space: nowrap">
                <button
                  v-if="settings.defaultPreset === p.file"
                  class="button is-small"
                  title="Stop applying this preset when a snapshot is opened"
                  @click="settings.defaultPreset = null"
                >
                  <MIcon name="star" /><span>Unset default</span>
                </button>
                <button
                  v-else
                  class="button is-small"
                  title="Apply this preset when a snapshot is opened"
                  @click="settings.defaultPreset = p.file"
                >
                  <MIcon name="star_border" /><span>Set as default</span>
                </button>
                <button
                  class="button is-small"
                  :disabled="settings.defaultPreset === p.file"
                  :title="
                    settings.defaultPreset === p.file
                      ? 'The default preset cannot be deleted'
                      : 'Delete this preset'
                  "
                  aria-label="Delete the preset"
                  @click="remove(p)"
                >
                  <MIcon name="delete" />
                </button>
              </td>
            </tr>
          </tbody>
        </table>
        <p v-else class="hint">
          No preset found. They are read from <code>VIEWER_PRESETS_LOCATION</code>.
        </p>
        <p
          v-if="message"
          class="is-size-7"
          :class="message.error ? 'has-text-danger' : 'has-text-success'"
        >
          {{ message.text }}
        </p>
        <p class="hint">
          The default preset is applied when a snapshot is opened without a shared view. Presets are
          created from the "Diagram definition" panel.
        </p>
      </section>
    </template>

    <!-- Import / Export -->
    <section v-if="tab === 'import-export'">
      <p class="hint">
        Importing and exporting the application settings as a file is not available yet.
      </p>
    </section>
  </div>
</template>

<style scoped>
.settings {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 1rem 1.5rem;
  max-width: 900px;
}
section {
  margin-bottom: 1.5rem;
}
.heading {
  font-size: 11px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--c-text-muted);
  margin-bottom: 6px;
}
.sources li {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 4px;
}
.sources .tag {
  flex: none;
  min-width: 90px;
}
.sources code {
  overflow-wrap: anywhere;
}
.hint {
  font-size: 11px;
  color: var(--c-text-muted);
  margin-top: 4px;
}
</style>
