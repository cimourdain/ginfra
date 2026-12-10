<script setup lang="ts">
import { computed, onMounted, ref } from "vue"
import { Logger } from "@ginfra/core"
import MIcon from "./MIcon.vue"
import { diagramThemes, themes } from "../theme"
import { saveError, settings, settingsWritable } from "../lib/settings"
import {
  deleteDiagramConfiguration,
  diagramConfigurationPath,
  findDiagramConfiguration,
  listDiagramConfigurations,
  type DiagramConfigurationInfo,
} from "../lib/options"
import { findSnapshot, snapshotPath, type SnapshotRef } from "../lib/share-link"

const fileLogger = new Logger("components/SettingsPage")

const tabs = [
  { id: "general", label: "General" },
  { id: "diagram", label: "Diagram" },
] as const
const tab = ref<(typeof tabs)[number]["id"]>("general")

// ── General: locations (set on the server, read-only here) ────────────────────
/** Shown in this order; `key` is the field of `/locations.json`. */
const locationSections = [
  {
    key: "config",
    title: "Application settings file",
    variable: "VIEWER_APP_SETTINGS_FILEPATH",
  },
  {
    key: "diagramConfigurations",
    title: "Diagram Configurations paths",
    variable: "VIEWER_DIAGRAM_CONFIGURATIONS_LOCATIONS",
  },
  { key: "snapshots", title: "Snapshots paths", variable: "SNAPSHOTS_LOCATIONS" },
  {
    key: "processed",
    title: "Processed diagrams path",
    variable: "VIEWER_PROCESSED_DIAGRAM_LOCATION",
  },
] as const
type LocationKey = (typeof locationSections)[number]["key"]

const locations = ref<Record<LocationKey, string[]> | null>(null) // null until loaded
const locationsUnknown = ref(false)

/** Tag of a location: an `s3://` path, a local folder, or another (unsupported) URL scheme. */
function locationKind(location: string) {
  if (location.startsWith("s3://")) return { label: "S3", style: "is-warning" }
  if (location.includes("://")) return { label: "Unsupported", style: "is-danger" }
  return { label: "Local", style: "is-info" }
}

async function loadLocations() {
  fileLogger.debug("Loading the locations")
  try {
    const res = await fetch("/locations.json")
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const body = (await res.json()) as Record<string, unknown>
    const entries = locationSections.map(({ key }) => {
      const value = [body[key]].flat()
      if (!value.every((v) => typeof v === "string")) throw new Error("Unexpected response")
      return [key, value]
    })
    locations.value = Object.fromEntries(entries) as Record<LocationKey, string[]>
  } catch (err) {
    fileLogger.warn("Could not load the locations", { err })
    locationsUnknown.value = true
  }
}
onMounted(loadLocations)

// ── Diagram: default diagram ─────────────────────────────────────────────────
const snapshots = ref<SnapshotRef[]>([])
const snapshotsError = ref<string | null>(null)

async function loadSnapshots() {
  try {
    const res = await fetch("/snapshots/")
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const { files, errors } = (await res.json()) as {
      files: SnapshotRef[]
      errors: { error: string }[]
    }
    snapshots.value = files
    snapshotsError.value = errors.map((e) => e.error).join("; ") || null
  } catch (err) {
    fileLogger.warn("Could not list the snapshots", { err })
    snapshotsError.value = `Could not list the snapshots: ${String(err)}`
  }
}
onMounted(loadSnapshots)

/** The default snapshot as a path of the list; empty for the latest one. */
const defaultSnapshot = computed({
  get() {
    const ref = settings.defaultSnapshot
    if (!ref) return ""
    const file = findSnapshot(snapshots.value, ref)
    return file ? snapshotPath(file) : ref
  },
  set(path: string) {
    settings.defaultSnapshot = path || null
  },
})
const defaultSnapshotMissing = computed(
  () => !!defaultSnapshot.value && !findSnapshot(snapshots.value, defaultSnapshot.value)
)

// ── Diagram: Diagram Configurations ─────────────────────────────────────
const diagramConfigurations = ref<DiagramConfigurationInfo[]>([])
const message = ref<{ text: string; error: boolean } | null>(null)

const defaultPath = computed(() => {
  const ref = settings.defaultDiagramConfiguration
  const config = ref ? findDiagramConfiguration(diagramConfigurations.value, ref) : undefined
  return config && diagramConfigurationPath(config)
})
const isDefault = (c: DiagramConfigurationInfo) => diagramConfigurationPath(c) === defaultPath.value

// ── Diagram: Diagram Configuration of each snapshot ──────────────────────
/** The rows of the form; one is saved once both of its values are chosen. */
const rows = ref(settings.snapshotDiagramConfigurations.map((r) => ({ ...r })))

function saveRows() {
  settings.snapshotDiagramConfigurations = rows.value
    .filter((r) => r.snapshot && r.diagramConfiguration)
    .map((r) => ({ ...r }))
}
const addRow = () => rows.value.push({ snapshot: "", diagramConfiguration: "" })
function removeRow(index: number) {
  rows.value.splice(index, 1)
  saveRows()
}

/** A snapshot of a row as a path of the list; kept as written when it is not found. */
const shownSnapshot = (ref: string) => {
  const file = ref ? findSnapshot(snapshots.value, ref) : undefined
  return file ? snapshotPath(file) : ref
}
const shownDiagramConfiguration = (ref: string) => {
  const config = ref ? findDiagramConfiguration(diagramConfigurations.value, ref) : undefined
  return config ? diagramConfigurationPath(config) : ref
}
/** A snapshot has one row only. */
const takenByAnotherRow = (path: string, index: number) =>
  rows.value.some((r, i) => i !== index && shownSnapshot(r.snapshot) === path)
const usedBySnapshot = (c: DiagramConfigurationInfo) =>
  rows.value.some(
    (r) => shownDiagramConfiguration(r.diagramConfiguration) === diagramConfigurationPath(c)
  )

async function refresh() {
  try {
    const { files, errors } = await listDiagramConfigurations()
    diagramConfigurations.value = files
    if (errors.length) {
      message.value = { text: errors.map((e) => e.error).join("; "), error: true }
    }
  } catch (err) {
    message.value = { text: String(err), error: true }
  }
}
onMounted(refresh)

async function remove(c: DiagramConfigurationInfo) {
  if (!window.confirm(`Delete the Diagram Configuration "${c.name}"?`)) return
  try {
    await deleteDiagramConfiguration(c)
    message.value = { text: `Diagram Configuration "${c.name}" deleted`, error: false }
    await refresh()
  } catch (err) {
    message.value = { text: String(err), error: true }
  }
}
</script>

<template>
  <div class="settings">
    <h1 class="title is-5">Settings</h1>
    <div v-if="!settingsWritable" class="notification is-warning is-size-7" role="alert">
      The configuration location is read-only: the settings changed here will not be saved, and will
      be lost when the page is reloaded.
    </div>
    <div v-else-if="saveError" class="notification is-danger is-size-7" role="alert">
      The settings could not be saved in <code>settings.json</code> and will be lost when the page
      is reloaded: {{ saveError }}
    </div>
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
          <select v-model="settings.appTheme" aria-label="Application theme">
            <option v-for="t in themes" :key="t.id" :value="t.id">{{ t.label }}</option>
          </select>
        </div>
        <p class="hint">Applied immediately.</p>
      </section>

      <section v-for="s in locationSections" :key="s.key">
        <h2 class="heading">{{ s.title }}</h2>
        <p v-if="locationsUnknown" class="is-size-7 has-text-danger">
          Unknown: the viewer server did not return it.
        </p>
        <p v-else-if="locations === null" class="hint">Loading…</p>
        <ul v-else class="locations" :aria-label="s.title">
          <li v-for="(location, i) in locations[s.key]" :key="i">
            <span class="tag is-light" :class="locationKind(location).style">
              {{ locationKind(location).label }}
            </span>
            <code>{{ location }}</code>
          </li>
        </ul>
        <p class="hint">
          Set with <code>{{ s.variable }}</code> in <code>.env</code>, read when the viewer starts.
        </p>
      </section>
    </template>

    <!-- Diagram -->
    <template v-if="tab === 'diagram'">
      <section>
        <h2 class="heading">Default diagram</h2>
        <div class="select is-small">
          <select v-model="defaultSnapshot" aria-label="Default diagram">
            <option value="">Latest snapshot</option>
            <option v-if="defaultSnapshotMissing" :value="defaultSnapshot">
              {{ defaultSnapshot }} (not found)
            </option>
            <option v-for="f in snapshots" :key="snapshotPath(f)" :value="snapshotPath(f)">
              {{ snapshotPath(f) }}
            </option>
          </select>
        </div>
        <p v-if="snapshotsError" class="is-size-7 has-text-danger">{{ snapshotsError }}</p>
        <p class="hint">Loaded when the application is opened, except from a shared view.</p>
      </section>

      <section>
        <h2 class="heading">Default interactivity</h2>
        <label class="checkbox is-size-7" style="display: block">
          <input v-model="settings.linksOnClick" type="checkbox" />
          Only display links on click on a resource
        </label>
        <label class="checkbox is-size-7" style="display: block">
          <input v-model="settings.showDefinitionOnClick" type="checkbox" />
          Show the resource definition on click
        </label>
        <p class="hint">
          Used when a snapshot is opened. A Diagram Configuration or a shared view keeps its own
          values.
        </p>
      </section>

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
        <h2 class="heading">Diagram Configurations</h2>
        <table v-if="diagramConfigurations.length" class="table is-narrow is-fullwidth">
          <thead>
            <tr>
              <th>Name</th>
              <th>Description</th>
              <th>Location</th>
              <th />
            </tr>
          </thead>
          <tbody>
            <tr v-for="c in diagramConfigurations" :key="diagramConfigurationPath(c)">
              <td>
                {{ c.name }}
                <span v-if="isDefault(c)" class="tag is-info is-light ml-1">default</span>
              </td>
              <td class="is-size-7">{{ c.description }}</td>
              <td class="is-size-7">{{ c.source }}</td>
              <td class="has-text-right" style="white-space: nowrap">
                <button
                  v-if="isDefault(c)"
                  class="button is-small"
                  title="Stop applying it when a snapshot is opened"
                  @click="settings.defaultDiagramConfiguration = null"
                >
                  <MIcon name="star" /><span>Unset default</span>
                </button>
                <button
                  v-else
                  class="button is-small"
                  title="Apply it when a snapshot is opened"
                  @click="settings.defaultDiagramConfiguration = diagramConfigurationPath(c)"
                >
                  <MIcon name="star_border" /><span>Set as default</span>
                </button>
                <button
                  class="button is-small"
                  :disabled="isDefault(c) || usedBySnapshot(c) || !c.writable"
                  :title="
                    isDefault(c)
                      ? 'The default one cannot be deleted'
                      : usedBySnapshot(c)
                        ? 'One used by a snapshot cannot be deleted'
                        : c.writable
                          ? 'Delete'
                          : 'This location is read-only'
                  "
                  aria-label="Delete the Diagram Configuration"
                  @click="remove(c)"
                >
                  <MIcon name="delete" />
                </button>
              </td>
            </tr>
          </tbody>
        </table>
        <p v-else class="hint">No Diagram Configuration found.</p>
        <p v-if="settings.defaultDiagramConfiguration && !defaultPath" class="is-size-7">
          Default not found: <code>{{ settings.defaultDiagramConfiguration }}</code>
          <button class="button is-small ml-1" @click="settings.defaultDiagramConfiguration = null">
            Unset default
          </button>
        </p>
        <p
          v-if="message"
          class="is-size-7"
          :class="message.error ? 'has-text-danger' : 'has-text-success'"
        >
          {{ message.text }}
        </p>
        <p class="hint">
          The default one is applied when a snapshot is opened without a shared view, unless the
          snapshot has its own below. They are created from the "Diagram Configuration" panel.
        </p>
      </section>

      <section>
        <h2 class="heading">Diagram Configuration by snapshot</h2>
        <table v-if="rows.length" class="table is-narrow is-fullwidth">
          <thead>
            <tr>
              <th>Snapshot</th>
              <th>Diagram Configuration</th>
              <th />
            </tr>
          </thead>
          <tbody>
            <tr v-for="(row, i) in rows" :key="i">
              <td>
                <div class="select is-small is-fullwidth">
                  <select
                    :value="shownSnapshot(row.snapshot)"
                    :aria-label="`Snapshot of row ${i + 1}`"
                    @change="
                      ((row.snapshot = ($event.target as HTMLSelectElement).value), saveRows())
                    "
                  >
                    <option value="" disabled>Choose a snapshot…</option>
                    <option
                      v-if="row.snapshot && !findSnapshot(snapshots, row.snapshot)"
                      :value="row.snapshot"
                    >
                      {{ row.snapshot }} (not found)
                    </option>
                    <option
                      v-for="f in snapshots"
                      :key="snapshotPath(f)"
                      :value="snapshotPath(f)"
                      :disabled="takenByAnotherRow(snapshotPath(f), i)"
                    >
                      {{ snapshotPath(f) }}
                    </option>
                  </select>
                </div>
              </td>
              <td>
                <div class="select is-small is-fullwidth">
                  <select
                    :value="shownDiagramConfiguration(row.diagramConfiguration)"
                    :aria-label="`Diagram Configuration of row ${i + 1}`"
                    @change="
                      ((row.diagramConfiguration = ($event.target as HTMLSelectElement).value),
                      saveRows())
                    "
                  >
                    <option value="" disabled>Choose a configuration…</option>
                    <option
                      v-if="
                        row.diagramConfiguration &&
                        !findDiagramConfiguration(diagramConfigurations, row.diagramConfiguration)
                      "
                      :value="row.diagramConfiguration"
                    >
                      {{ row.diagramConfiguration }} (not found)
                    </option>
                    <option
                      v-for="c in diagramConfigurations"
                      :key="diagramConfigurationPath(c)"
                      :value="diagramConfigurationPath(c)"
                    >
                      {{ c.name }} — {{ c.source }}
                    </option>
                  </select>
                </div>
              </td>
              <td class="has-text-right">
                <button
                  class="button is-small"
                  title="Remove"
                  :aria-label="`Remove row ${i + 1}`"
                  @click="removeRow(i)"
                >
                  <MIcon name="delete" />
                </button>
              </td>
            </tr>
          </tbody>
        </table>
        <button class="button is-small" @click="addRow">
          <MIcon name="add" /><span>Add</span>
        </button>
        <p class="hint">
          Applied when the snapshot is opened without a shared view, instead of the default one. A
          row is saved once both are chosen.
        </p>
      </section>
    </template>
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
.locations li {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 4px;
}
.locations .tag {
  flex: none;
  min-width: 90px;
}
.locations code {
  overflow-wrap: anywhere;
}
.hint {
  font-size: 11px;
  color: var(--c-text-muted);
  margin-top: 4px;
}
</style>
