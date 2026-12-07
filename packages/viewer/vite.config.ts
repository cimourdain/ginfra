import { existsSync, mkdirSync, readdirSync, unlinkSync, writeFileSync } from "node:fs"
import type { ServerResponse } from "node:http"
import { pipeline } from "node:stream"
import { fileURLToPath } from "node:url"
import { basename, join, resolve, extname } from "node:path"
import { defineConfig, loadEnv } from "vite"
import vue from "@vitejs/plugin-vue"
import { Logger } from "../core/src/utils/logger.ts"
import {
  DEFAULT_SOURCE,
  DiagramFiles,
  DiagramFilesError,
  parseDiagramFilesSources,
  type DiagramFilesErrorKind,
} from "./server/diagram-files.ts"
import { guardRequest } from "./server/request-guard.ts"
import { ViewerFiles } from "./server/viewer-files.ts"
import { resolveViewerConfig } from "./server/viewer-config.ts"

const fileLogger = new Logger("vite.config")

const DIAGRAM_FILES_STATUS: Record<DiagramFilesErrorKind, number> = {
  "invalid-name": 400,
  "forbidden-source": 403,
  "not-found": 404,
  unreachable: 502,
}

/** Ends a response with the JSON `{ error }` body of a request which could not read a file. */
function sendReadError(res: ServerResponse, err: unknown, message: string) {
  const known = err instanceof DiagramFilesError
  if (!known) fileLogger.warn(message, { err })
  res.statusCode = known ? DIAGRAM_FILES_STATUS[err.kind] : 500
  res.setHeader("Content-Type", "application/json")
  res.end(JSON.stringify({ error: known ? err.message : message }))
}

/**
 * Decodes the file name of a request path.
 *
 * @throws {DiagramFilesError} `invalid-name` when the URL encoding is malformed.
 */
function decodeFileName(encoded: string): string {
  try {
    return decodeURIComponent(encoded)
  } catch (err) {
    fileLogger.error("Malformed snapshot file name", { encoded, err })
    throw new DiagramFilesError("invalid-name", "Invalid snapshot file name")
  }
}

export default defineConfig(({ mode }) => {
  const projectRoot = resolve(__dirname, "../..")
  const env = loadEnv(mode, projectRoot, "") // load from project root

  const diagramFilesSources = parseDiagramFilesSources(env.DIAGRAM_FILES_ALLOWED_SOURCES)
  const s3 = {
    profile: env.DIAGRAM_FILES_AWS_PROFILE?.trim() || undefined,
    region: env.DIAGRAM_FILES_AWS_REGION?.trim() || undefined,
  }
  const snapshots = new DiagramFiles(diagramFilesSources, projectRoot, s3)
  const viewerFiles = new ViewerFiles(env, projectRoot, s3)
  const configDir = join(projectRoot, "config")

  // Collect config/viewer.* files (sorted) as the base viewer config
  const viewerConfigFiles = existsSync(configDir)
    ? readdirSync(configDir)
        .filter((f) => f.startsWith("viewer."))
        .sort()
        .map((f) => join(configDir, f))
    : []

  // VIEWER_SPECS_OVERRIDES: comma-separated local paths or remote URLs
  const viewerSpecsOverrides = (env.VIEWER_SPECS_OVERRIDES ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)

  // Resolve the merged viewer config once at server startup
  let specPromise: Promise<unknown> | null = null
  function getSpec() {
    if (!specPromise) {
      specPromise = resolveViewerConfig([...viewerConfigFiles, ...viewerSpecsOverrides])
    }
    return specPromise
  }

  // The middlewares below run before Vite's own `Host` and CORS checks, so each one calls
  // `guardRequest` first. `server.allowedHosts` must never be set to `true`: it would disable both
  // Vite's `Host` check and the guard's one, and let any website reach the server by DNS rebinding.
  return {
    resolve: {
      alias: {
        "@ginfra/core": fileURLToPath(new URL("../core/src/browser.ts", import.meta.url)),
      },
    },
    plugins: [
      vue(),
      {
        name: "serve-snapshots",
        configureServer(server) {
          // GET /snapshots → { files: [{ source, name }], errors: [{ source, error }] }
          // GET /snapshots/<file>?source=<entry> → the file of that source (default: snapshots)
          server.middlewares.use("/snapshots", async (req, res) => {
            if (!guardRequest(req, res, server.config.server)) return
            try {
              const [path, ...query] = (req.url ?? "/").split("?")
              if (path === "/" || path === "") {
                const listing = await snapshots.list()
                res.setHeader("Content-Type", "application/json")
                res.end(JSON.stringify(listing))
                return
              }
              const name = decodeFileName(path.replace(/^\//, ""))
              const source = new URLSearchParams(query.join("?")).get("source") ?? DEFAULT_SOURCE
              const content = await snapshots.open(source, name)
              res.setHeader("Content-Type", "application/json")
              pipeline(content, res, (err) => {
                if (err) fileLogger.warn("Snapshot transfer interrupted", { source, name, err })
              })
            } catch (err) {
              sendReadError(res, err, "Could not read the snapshot")
            }
          })
        },
      },
      {
        name: "serve-diagram-files-sources",
        configureServer(server) {
          // GET /diagram-files/sources → { sources }, as configured when the server started
          server.middlewares.use("/diagram-files/sources", (req, res, next) => {
            if (!guardRequest(req, res, server.config.server)) return
            // The mount path also matches the paths below it, which are not this endpoint.
            if ((req.url ?? "/").split("?")[0] !== "/") {
              next()
              return
            }
            res.setHeader("Content-Type", "application/json")
            if (req.method !== "GET") {
              res.statusCode = 405
              res.setHeader("Allow", "GET")
              res.end(JSON.stringify({ error: "Method not allowed" }))
              return
            }
            res.end(JSON.stringify({ sources: diagramFilesSources }))
          })
        },
      },
      {
        name: "serve-presets",
        configureServer(server) {
          // GET /presets → [{ file, name, description }]; GET /presets/<file> → the preset JSON.
          // Presets live in VIEWER_PRESETS_LOCATION (outside config/viewer.*), so they are never
          // merged into the spec of every snapshot: the user loads them on demand.
          server.middlewares.use("/presets", (req, res, next) => {
            if (!guardRequest(req, res, server.config.server)) return
            const url = (req.url ?? "/").split("?")[0]
            res.setHeader("Content-Type", "application/json")

            // Decoded here, once: a malformed URL throwing in a request callback would stop the server
            let requested: string
            try {
              requested = decodeURIComponent(url.replace(/^\//, ""))
            } catch (err) {
              fileLogger.warn("Malformed preset file name", { url, err })
              res.statusCode = 400
              res.end(JSON.stringify({ error: "Invalid preset file name" }))
              return
            }

            if (!["POST", "PUT", "DELETE"].includes(req.method ?? "")) {
              const read = async () => {
                if (url === "/" || url === "") {
                  res.end(JSON.stringify(await viewerFiles.listPresets()))
                  return
                }
                const preset = await viewerFiles.readPreset(requested)
                if (preset === undefined) next()
                else res.end(preset)
              }
              read().catch((err) => sendReadError(res, err, "Could not read the presets"))
              return
            }

            const presetsDir = viewerFiles.presetsFolder
            if (!presetsDir) {
              res.statusCode = 405
              res.end(JSON.stringify({ error: "The presets of this location are read-only" }))
              return
            }

            // POST /presets → create a preset { name, description?, options }; 409 if it exists
            if (req.method === "POST") {
              let body = ""
              req.on("data", (chunk) => (body += chunk))
              req.on("end", () => {
                try {
                  const preset = JSON.parse(body) as { name?: string }
                  const slug = (preset.name ?? "")
                    .trim()
                    .toLowerCase()
                    .replace(/[^a-z0-9]+/g, "-")
                    .replace(/^-+|-+$/g, "")
                  if (!slug) throw new Error("A preset name is required")
                  const file = join(presetsDir, `${slug}.json`)
                  if (existsSync(file)) {
                    res.statusCode = 409
                    res.end(JSON.stringify({ error: `A preset named "${slug}" already exists` }))
                    return
                  }
                  mkdirSync(presetsDir, { recursive: true })
                  writeFileSync(file, JSON.stringify(preset, null, 2) + "\n")
                  res.end(JSON.stringify({ file: `${slug}.json` }))
                } catch (err) {
                  res.statusCode = 400
                  res.end(JSON.stringify({ error: String(err) }))
                }
              })
              return
            }

            // PUT /presets/<file> → replace an existing preset { name, description?, options }
            if (req.method === "PUT") {
              let body = ""
              req.on("data", (chunk) => (body += chunk))
              req.on("end", () => {
                const name = requested
                const file = join(presetsDir, name)
                if (basename(name) !== name || extname(name) !== ".json" || !existsSync(file)) {
                  res.statusCode = 404
                  res.end(JSON.stringify({ error: `Unknown preset "${name}"` }))
                  return
                }
                try {
                  writeFileSync(file, JSON.stringify(JSON.parse(body), null, 2) + "\n")
                  res.end(JSON.stringify({ file: name }))
                } catch (err) {
                  res.statusCode = 400
                  res.end(JSON.stringify({ error: String(err) }))
                }
              })
              return
            }

            // DELETE /presets/<file> → remove a preset
            if (req.method === "DELETE") {
              const name = requested
              const file = join(presetsDir, name)
              if (basename(name) !== name || extname(name) !== ".json" || !existsSync(file)) {
                res.statusCode = 404
                res.end(JSON.stringify({ error: `Unknown preset "${name}"` }))
                return
              }
              unlinkSync(file)
              res.end(JSON.stringify({ file: name }))
              return
            }
          })
        },
      },
      {
        name: "serve-settings",
        configureServer(server) {
          // GET /settings.json → the default settings of VIEWER_CONFIG_LOCATION, {} when none
          server.middlewares.use("/settings.json", async (req, res) => {
            if (!guardRequest(req, res, server.config.server)) return
            try {
              const settings = await viewerFiles.settings()
              res.setHeader("Content-Type", "application/json")
              res.end(JSON.stringify(settings))
            } catch (err) {
              sendReadError(res, err, "Could not read the settings")
            }
          })
        },
      },
      {
        name: "serve-viewer-config",
        configureServer(server) {
          // Serve /viewer-config.json — the merged DiagramSpec resolved from config/viewer.*
          // and any VIEWER_SPECS_OVERRIDES entries
          // The spec is resolved once: re-resolve it (and reload the page) when a viewer.* file
          // changes, so config edits never need a server restart.
          server.watcher.add(configDir)
          const onConfigChange = (file: string) => {
            if (resolve(file).startsWith(configDir) && basename(file).startsWith("viewer.")) {
              specPromise = null
              server.ws.send({ type: "full-reload" })
            }
          }
          for (const event of ["add", "change", "unlink"]) server.watcher.on(event, onConfigChange)

          server.middlewares.use("/viewer-config.json", async (req, res) => {
            if (!guardRequest(req, res, server.config.server)) return
            try {
              const spec = await getSpec()
              res.setHeader("Content-Type", "application/json")
              res.end(JSON.stringify(spec))
            } catch (err) {
              res.statusCode = 500
              res.end(JSON.stringify({ error: String(err) }))
            }
          })
        },
      },
    ],
  }
})
