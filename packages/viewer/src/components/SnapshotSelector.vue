<script setup lang="ts">
import { sha256 } from "@ginfra/core"
import { computed, ref, onMounted, watch } from "vue"
import { Logger } from "@ginfra/core"
import MIcon from "./MIcon.vue"
import { DEFAULT_SOURCE, findSnapshot, type SnapshotRef } from "../lib/share-link"
import { settings } from "../lib/settings"
import type { InfraSnapshot } from "../types"

const fileLogger = new Logger("components/SnapshotSelector")

const props = defineProps<{ preferred?: SnapshotRef }>()
const emit = defineEmits<{
  /** `source` is the diagram files source of the file, null for an uploaded one. */
  (
    e: "loaded",
    snapshot: InfraSnapshot,
    filename: string,
    source: string | null,
    /** Hash of the file, to cache its diagrams; undefined for an uploaded one. */
    hash?: string
  ): void
  /** Whether the snapshots are being listed or a file is being read. */
  (e: "loading", loading: boolean): void
}>()

/** Answer of `GET /snapshots/`. */
interface SnapshotListing {
  readonly files: readonly SnapshotRef[]
  readonly errors: readonly { readonly source: string; readonly error: string }[]
}

const listing = ref<SnapshotListing>({ files: [], errors: [] })
const sources = ref<readonly string[]>([]) // configured entries
const loading = ref(true)
const selected = ref(-1) // index in `listing.files`; -1 when none of them is chosen
const error = ref<string | null>(null)
// Bumped by every choice of a file: an answer arriving after a newer choice is dropped.
let latestRequest = 0
const reading = ref(0) // files being fetched or read

watch(
  () => loading.value || reading.value > 0,
  (busy) => emit("loading", busy),
  { immediate: true }
)

/** The files grouped by source, in the configured order; a single group when there is one source. */
const groups = computed(() => {
  const files = listing.value.files.map((file, index) => ({ ...file, index }))
  if (sources.value.length < 2) return [{ source: null, files }]
  return sources.value
    .map((source) => ({ source, files: files.filter((file) => file.source === source) }))
    .filter((group) => group.files.length)
})

const selectedTitle = computed(() => {
  const file = listing.value.files[selected.value]
  return file && sources.value.length > 1 ? `${file.source} · ${file.name}` : undefined
})

/** @returns The `error` of the JSON body of a failed response, or else its status. */
async function serverError(res: Response): Promise<string> {
  const body = (await res.json().catch(() => undefined)) as { error?: unknown } | undefined
  return typeof body?.error === "string" ? body.error : `HTTP ${res.status}`
}

/**
 * @returns The response, when it is successful.
 * @throws {Error} With the error of the server otherwise.
 */
async function request(url: string): Promise<Response> {
  const res = await fetch(url)
  if (res.ok) return res
  const message = await serverError(res)
  fileLogger.error("Request failed", { url, status: res.status, message })
  throw new Error(message)
}

/**
 * Reads the configured sources, which decide whether the files are grouped. Without them, the
 * sources named by the listing are used.
 */
async function fetchSources(): Promise<string[]> {
  try {
    const res = await request("/locations.json")
    const body = (await res.json()) as { snapshots?: unknown }
    return Array.isArray(body.snapshots) ? [...new Set(body.snapshots.map(String))] : []
  } catch (err) {
    fileLogger.warn("Could not load the diagram files sources", { err })
    return []
  }
}

/**
 * Lists the files of every source, then opens the shared one, or else the default one of the
 * settings, or else the latest. A shared file which cannot be opened is never replaced by another
 * one; a default file which is not listed is, with a message.
 */
onMounted(async () => {
  fileLogger.debug("Listing the snapshots")
  try {
    const [res, configured] = await Promise.all([request("/snapshots/"), fetchSources()])
    const body = (await res.json()) as SnapshotListing
    const named = [...body.files, ...body.errors].map((entry) => entry.source)
    sources.value = configured.length ? configured : [...new Set(named)]
    listing.value = body
    fileLogger.debug(`Listed ${body.files.length} snapshot(s)`)
  } catch (err) {
    fileLogger.warn("Could not list the snapshots", { err })
    error.value = `Could not list the snapshots: ${err instanceof Error ? err.message : err}`
  } finally {
    loading.value = false
  }
  if (latestRequest) return // a file was uploaded meanwhile
  const { files } = listing.value
  const wanted = props.preferred
  if (wanted) {
    selected.value = files.findIndex((f) => f.source === wanted.source && f.name === wanted.name)
    // Asked even when not listed: the server tells why it cannot be opened.
    await load(wanted)
  } else if (files.length) {
    const ref = settings.defaultSnapshot
    const preferred = ref ? findSnapshot(files, ref) : undefined
    selected.value = preferred ? files.indexOf(preferred) : 0
    await load(files[selected.value])
    if (ref && !preferred && !error.value) {
      error.value = `Default diagram "${ref}" not found: showing the latest one.`
    }
  }
})

/** Opens the file chosen in the list. */
async function onSelect(e: Event) {
  selected.value = Number((e.target as HTMLSelectElement).value)
  const file = listing.value.files[selected.value]
  if (file) await load(file)
}

/** Fetches a file from its source and emits it. */
async function load({ source, name }: SnapshotRef) {
  fileLogger.debug("Loading a snapshot", { source, name })
  const choice = ++latestRequest
  error.value = null
  reading.value++
  try {
    const res = await request(
      `/snapshots/${encodeURIComponent(name)}?source=${encodeURIComponent(source)}`
    )
    const text = await res.text()
    const snapshot = JSON.parse(text) as InfraSnapshot
    const hash = await sha256(text)
    if (choice === latestRequest) emit("loaded", snapshot, name, source, hash)
  } catch (err) {
    fileLogger.warn("Could not load the snapshot", { source, name, err })
    if (choice !== latestRequest) return
    const from = source === DEFAULT_SOURCE && sources.value.length < 2 ? "" : ` from ${source}`
    error.value = `Failed to load ${name}${from}: ${err instanceof Error ? err.message : err}`
  } finally {
    reading.value--
  }
}

/** Reads a local file in the browser: it is never sent to the server. */
async function onFileUpload(evt: Event) {
  const file = (evt.target as HTMLInputElement).files?.[0]
  if (!file) return
  const choice = ++latestRequest
  error.value = null
  reading.value++
  try {
    const snapshot = JSON.parse(await file.text()) as InfraSnapshot
    if (choice === latestRequest) emit("loaded", snapshot, file.name, null)
  } catch (err) {
    fileLogger.warn("Invalid uploaded file", { name: file.name, err })
    error.value = "Invalid JSON file."
  } finally {
    reading.value--
  }
}
</script>

<template>
  <div class="is-flex is-align-items-center" style="gap: 10px; flex-wrap: wrap">
    <div class="field mb-0">
      <div class="control">
        <div class="select is-small">
          <select
            v-if="listing.files.length"
            :value="selected"
            :title="selectedTitle"
            aria-label="Snapshot"
            @change="onSelect"
          >
            <option v-if="selected < 0" :value="-1" disabled>Select a snapshot</option>
            <template v-for="group in groups" :key="group.source ?? ''">
              <optgroup v-if="group.source !== null" :label="group.source">
                <option v-for="f in group.files" :key="f.index" :value="f.index">
                  {{ f.name }}
                </option>
              </optgroup>
              <template v-else>
                <option v-for="f in group.files" :key="f.index" :value="f.index">
                  {{ f.name }}
                </option>
              </template>
            </template>
          </select>
          <select v-else disabled aria-label="Snapshot">
            <option>{{ loading ? "Loading…" : "No snapshots found" }}</option>
          </select>
        </div>
      </div>
    </div>

    <label
      class="button is-small"
      style="cursor: pointer"
      title="Upload a snapshot from your computer"
      aria-label="Upload a snapshot"
    >
      <MIcon name="folder_open" />
      <input type="file" accept=".json" style="display: none" @change="onFileUpload" />
    </label>

    <!-- more buttons of the row -->
    <slot />

    <p v-for="e in listing.errors" :key="e.source" class="help is-danger mb-0 message">
      {{ e.error }}
    </p>
    <p v-if="error" class="help is-danger mb-0 message" role="alert">{{ error }}</p>
  </div>
</template>

<style scoped>
.message {
  max-width: 32rem;
  white-space: normal;
  overflow-wrap: anywhere;
}
</style>
