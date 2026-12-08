import { normalizeOptions, type DiagramOptions } from "./options"

/**
 * Shareable view link:
 * `?snapshot=<snapshot file name>&source=<entry>&config=<base64url(JSON diagram options)>`.
 * The snapshot content is never part of the link, only its name and its source. `source` is only
 * written when it is not `DEFAULT_SOURCE`, which a link without it means.
 */

/** The diagram files source meant when none is named (same value as the dev server's). */
export const DEFAULT_SOURCE = "data/snapshots"

/** A snapshot of the dev server: the source holding it (entry as configured) and its name. */
export interface SnapshotRef {
  readonly source: string
  readonly name: string
}

/** `<location>/<file>`: identifies a snapshot, as the default one of the settings does. */
export const snapshotPath = ({ source, name }: SnapshotRef) =>
  `${source.replace(/\/+$/, "")}/${name}`

/**
 * @param ref - Path of a snapshot, or just its file name (the first listed one wins).
 */
export const findSnapshot = <T extends SnapshotRef>(files: readonly T[], ref: string) =>
  files.find((f) => snapshotPath(f) === ref) ?? files.find((f) => f.name === ref)

const toBase64Url = (text: string) => {
  const bytes = new TextEncoder().encode(text)
  let bin = ""
  bytes.forEach((b) => (bin += String.fromCharCode(b)))
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
}
const fromBase64Url = (b64: string) => {
  const bin = atob(b64.replace(/-/g, "+").replace(/_/g, "/"))
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)))
}

/**
 * @param snapshot - Snapshot of the dev server to open.
 * @param options - Diagram options of the view.
 * @returns The link to the view, based on the current URL.
 */
export function buildShareLink(snapshot: SnapshotRef, options: DiagramOptions): string {
  const url = new URL(window.location.href)
  url.search = ""
  url.hash = ""
  url.searchParams.set("snapshot", snapshot.name)
  if (snapshot.source !== DEFAULT_SOURCE) url.searchParams.set("source", snapshot.source)
  url.searchParams.set("config", toBase64Url(JSON.stringify(options)))
  return url.toString()
}

export interface SharedView {
  snapshot?: SnapshotRef
  options?: DiagramOptions
}

/** Read the view described by the current URL (empty when it is a plain URL). */
export function readShareLink(search = window.location.search): SharedView {
  const params = new URLSearchParams(search)
  const name = params.get("snapshot")
  // The server only reads the source when it is one of its configured entries.
  const view: SharedView = {
    snapshot: name ? { name, source: params.get("source") ?? DEFAULT_SOURCE } : undefined,
  }
  const config = params.get("config")
  if (config) {
    try {
      view.options = normalizeOptions(JSON.parse(fromBase64Url(config)))
    } catch {
      /* invalid config in the link: ignore it */
    }
  }
  return view
}
