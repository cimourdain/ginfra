import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
} from "node:fs"
import type { ServerResponse } from "node:http"
import { createHash } from "node:crypto"
import { pipeline } from "node:stream"
import { buffer } from "node:stream/consumers"
import { fileURLToPath } from "node:url"
import { basename, join, resolve, extname, sep } from "node:path"
import { defineConfig, loadEnv } from "vite"
import vue from "@vitejs/plugin-vue"
import { Logger } from "../core/src/utils/logger.ts"
import { processingVersion } from "../core/src/processing-version.ts"
import {
  DEFAULT_SOURCE,
  DiagramFiles,
  DiagramFilesError,
  parseDiagramFilesSources,
  type DiagramFilesErrorKind,
} from "./server/diagram-files.ts"
import { guardRequest } from "./server/request-guard.ts"
import { ViewerFiles } from "./server/viewer-files.ts"
import { resolveDiagramEngineSpec } from "./server/viewer-diagram-engine-spec.ts"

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

const LIB_DIR = resolve(__dirname, "src/lib")
const PROCESSING_DIR = resolve(__dirname, "../core/src/processing")
const VERSION_MODULE = "virtual:pipeline-version"

/** Hash of the code and dependencies computing the diagrams: saved results of another are unused. */
function pipelineVersion(): string {
  const files = readdirSync(LIB_DIR)
    .filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"))
    .sort()
    .map((f) => join(LIB_DIR, f))
  const hash = createHash("sha256")
  for (const file of [...files, resolve(__dirname, "package.json")]) hash.update(readFileSync(file))
  hash.update(processingVersion())
  return hash.digest("hex")
}

export default defineConfig(({ mode }) => {
  const projectRoot = resolve(__dirname, "../..")
  const env = loadEnv(mode, projectRoot, "") // load from project root

  const diagramFilesSources = parseDiagramFilesSources(env.SNAPSHOTS_LOCATIONS)
  const s3 = {
    profile: env.DIAGRAM_FILES_AWS_PROFILE?.trim() || undefined,
    region: env.DIAGRAM_FILES_AWS_REGION?.trim() || undefined,
  }
  const snapshots = new DiagramFiles(diagramFilesSources, projectRoot, s3)
  const viewerFiles = new ViewerFiles(env, projectRoot, s3)
  const configDir = join(projectRoot, "models", "defaults")

  // Collect models/defaults/viewer-diagram-engine-spec.* files (sorted) as the base viewer config
  const diagramEngineSpecFiles = existsSync(configDir)
    ? readdirSync(configDir)
        .filter((f) => f.startsWith("viewer-diagram-engine-spec."))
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
      // the file of the folder, which extends the built-in configuration (this one alone when the
      // folder holds none), then the overrides
      specPromise = viewerFiles
        .specFile()
        .then((file) =>
          resolveDiagramEngineSpec([
            ...(file ? [file] : diagramEngineSpecFiles),
            ...viewerSpecsOverrides,
          ])
        )
      // a failure is not kept: the next request resolves the configuration again
      specPromise.catch(() => (specPromise = null))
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
        name: "pipeline-version",
        resolveId: (id) => (id === VERSION_MODULE ? `\0${VERSION_MODULE}` : undefined),
        load: (id) =>
          id === `\0${VERSION_MODULE}`
            ? `export default ${JSON.stringify(pipelineVersion())}\n` +
              `export const processingVersion = ${JSON.stringify(processingVersion())}`
            : undefined,
        handleHotUpdate({ file, server }) {
          const module = server.moduleGraph.getModuleById(`\0${VERSION_MODULE}`)
          const sources = [LIB_DIR, PROCESSING_DIR]
          if (module && sources.some((dir) => file.startsWith(dir + sep))) {
            server.moduleGraph.invalidateModule(module)
          }
        },
      },
      {
        name: "serve-processed",
        configureServer(server) {
          // GET /processed/<name> → a saved result; PUT saves it, 405 when read-only
          server.middlewares.use("/processed", (req, res) => {
            if (!guardRequest(req, res, server.config.server)) return
            const name = (req.url ?? "/").split("?")[0].replace(/^\//, "")
            res.setHeader("Content-Type", "application/json")
            const fail = (status: number, error: string) => {
              res.statusCode = status
              res.end(JSON.stringify({ error }))
            }

            if (req.method === "GET") {
              viewerFiles
                .readResult(name)
                .then((content) => (content ? res.end(content) : fail(404, "Not found")))
                .catch((err) => sendReadError(res, err, "Could not read the saved result"))
              return
            }
            if (req.method !== "PUT") {
              res.setHeader("Allow", "GET, PUT")
              fail(405, "Method not allowed")
              return
            }
            if (!viewerFiles.resultsWritable) {
              fail(405, "The processed diagrams location is read-only")
              return
            }
            buffer(req)
              .then((content) => viewerFiles.saveResult(name, content))
              .then(() => res.end("{}"))
              .catch((err) => {
                fileLogger.warn("Could not save a result", { name, err })
                fail(400, err instanceof Error ? err.message : String(err))
              })
          })
        },
      },
      {
        name: "serve-snapshots",
        configureServer(server) {
          // GET /snapshots → { files: [{ source, name }], errors: [{ source, error }] }
          // GET /snapshots/<file>?source=<entry> → the file of that source (default: data/snapshots)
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
        name: "serve-locations",
        configureServer(server) {
          // GET /locations.json → { config, configWritable, diagramConfigurations,
          // writableDiagramConfigurations, snapshots }
          server.middlewares.use("/locations.json", (req, res) => {
            if (!guardRequest(req, res, server.config.server)) return
            res.setHeader("Content-Type", "application/json")
            if (req.method !== "GET") {
              res.statusCode = 405
              res.setHeader("Allow", "GET")
              res.end(JSON.stringify({ error: "Method not allowed" }))
              return
            }
            res.end(JSON.stringify({ ...viewerFiles.locations(), snapshots: diagramFilesSources }))
          })
        },
      },
      {
        name: "serve-diagram-configurations",
        configureServer(server) {
          // GET /diagram-configurations → { files: [{ source, file, name, description, writable }],
          // errors }; GET /diagram-configurations/<file>?source=<entry> → its JSON. They are never
          // merged into the spec of every snapshot: the user loads them on demand.
          server.middlewares.use("/diagram-configurations", (req, res, next) => {
            if (!guardRequest(req, res, server.config.server)) return
            const [url, ...query] = (req.url ?? "/").split("?")
            const source = new URLSearchParams(query.join("?")).get("source") ?? undefined
            res.setHeader("Content-Type", "application/json")
            const fail = (status: number, error: string) => {
              res.statusCode = status
              res.end(JSON.stringify({ error }))
            }

            // Decoded here, once: a malformed URL throwing in a request callback would stop the server
            let requested: string
            try {
              requested = decodeURIComponent(url.replace(/^\//, ""))
            } catch (err) {
              fileLogger.warn("Malformed Diagram Configuration file name", { url, err })
              fail(400, "Invalid Diagram Configuration file name")
              return
            }

            if (!["POST", "PUT", "DELETE"].includes(req.method ?? "")) {
              const read = async () => {
                if (url === "/" || url === "") {
                  res.end(JSON.stringify(await viewerFiles.listDiagramConfigurations()))
                  return
                }
                const content = await viewerFiles.readDiagramConfiguration(requested, source)
                if (content === undefined) next()
                else res.end(content)
              }
              read().catch((err) =>
                sendReadError(res, err, "Could not read the Diagram Configurations")
              )
              return
            }

            // POST names the location of the new one, by default the first writable one
            const folder = viewerFiles.writableFolder(source)
            if (!folder) {
              fail(405, "This Diagram Configuration location is read-only")
              return
            }

            // POST /diagram-configurations?source= → create { name, description?, options }; 409 if it exists
            if (req.method === "POST") {
              let body = ""
              req.on("data", (chunk) => (body += chunk))
              req.on("end", () => {
                try {
                  const content = JSON.parse(body) as { name?: string }
                  const slug = (content.name ?? "")
                    .trim()
                    .toLowerCase()
                    .replace(/[^a-z0-9]+/g, "-")
                    .replace(/^-+|-+$/g, "")
                  if (!slug) throw new Error("A name is required")
                  const file = join(folder, `${slug}.json`)
                  if (existsSync(file)) {
                    fail(409, `A Diagram Configuration named "${slug}" already exists`)
                    return
                  }
                  mkdirSync(folder, { recursive: true })
                  writeFileSync(file, JSON.stringify(content, null, 2) + "\n")
                  res.end(JSON.stringify({ file: `${slug}.json` }))
                } catch (err) {
                  fail(400, String(err))
                }
              })
              return
            }

            const file = join(folder, requested)
            const unknown = () =>
              basename(requested) !== requested ||
              extname(requested) !== ".json" ||
              !existsSync(file)

            // PUT /diagram-configurations/<file>?source= → replace an existing one
            if (req.method === "PUT") {
              let body = ""
              req.on("data", (chunk) => (body += chunk))
              req.on("end", () => {
                if (unknown()) {
                  fail(404, `Unknown Diagram Configuration "${requested}"`)
                  return
                }
                try {
                  writeFileSync(file, JSON.stringify(JSON.parse(body), null, 2) + "\n")
                  res.end(JSON.stringify({ file: requested }))
                } catch (err) {
                  fail(400, String(err))
                }
              })
              return
            }

            // DELETE /diagram-configurations/<file>?source= → remove one
            if (unknown()) {
              fail(404, `Unknown Diagram Configuration "${requested}"`)
              return
            }
            unlinkSync(file)
            res.end(JSON.stringify({ file: requested }))
          })
        },
      },
      {
        name: "serve-settings",
        configureServer(server) {
          // GET /settings.json → the settings of VIEWER_APP_SETTINGS_FILEPATH (see ViewerFiles), with the defaults
          // PUT /settings.json → update the keys given (null removes one); 405 when read-only
          server.middlewares.use("/settings.json", (req, res) => {
            if (!guardRequest(req, res, server.config.server)) return
            res.setHeader("Content-Type", "application/json")
            const fail = (status: number, error: string) => {
              res.statusCode = status
              res.end(JSON.stringify({ error }))
            }

            if (req.method === "GET") {
              viewerFiles
                .settings()
                .then((settings) => res.end(JSON.stringify(settings)))
                .catch((err) => sendReadError(res, err, "Could not read the settings"))
              return
            }
            if (req.method !== "PUT") {
              res.setHeader("Allow", "GET, PUT")
              fail(405, "Method not allowed")
              return
            }
            if (!viewerFiles.configWritable) {
              fail(405, "The application configuration location is read-only")
              return
            }
            let body = ""
            req.on("data", (chunk) => (body += chunk))
            req.on("end", async () => {
              try {
                await viewerFiles.saveSettings(JSON.parse(body))
                res.end("{}")
              } catch (err) {
                fileLogger.warn("Could not save the settings", { err })
                fail(400, err instanceof Error ? err.message : String(err))
              }
            })
          })
        },
      },
      {
        name: "serve-viewer-diagram-engine-spec",
        configureServer(server) {
          // Serve /viewer-diagram-engine-spec.json — the merged DiagramSpec resolved from
          // models/defaults/viewer-diagram-engine-spec.*, the file of VIEWER_DIAGRAM_ENGINE_SPEC_LOCATION
          // and the VIEWER_SPECS_OVERRIDES entries.
          // The spec is resolved once: re-resolve it (and reload the page) when one of those files
          // changes, so config edits never need a server restart.
          const userDir = viewerFiles.engineSpecFolder
          const configDirs = [configDir, userDir].filter((d) => d !== undefined)
          server.watcher.add(configDirs)
          const onConfigChange = (file: string) => {
            const inDir = (dir: string) => resolve(file).startsWith(dir + sep)
            const watched =
              (inDir(configDir) && basename(file).startsWith("viewer-diagram-engine-spec.")) ||
              (userDir !== undefined && inDir(userDir))
            if (watched) {
              specPromise = null
              server.ws.send({ type: "full-reload" })
            }
          }
          for (const event of ["add", "change", "unlink"]) server.watcher.on(event, onConfigChange)

          server.middlewares.use("/viewer-diagram-engine-spec.json", async (req, res) => {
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
