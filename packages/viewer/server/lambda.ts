/**
 * AWS Lambda handler of the viewer: serves the built application and the read-only endpoints the
 * dev server provides (see `vite.config.ts`). It accepts the events of a function URL, an HTTP API
 * (payload format 2.0) or an Application Load Balancer.
 *
 * It has no authentication of its own: whoever reaches it reads the snapshots of its sources.
 */
import { readdir, readFile } from "node:fs/promises"
import { dirname, extname, join, resolve, sep } from "node:path"
import { buffer } from "node:stream/consumers"
import { fileURLToPath } from "node:url"
import { gzipSync } from "node:zlib"
import { Logger } from "../../core/src/utils/logger.ts"
import {
  DEFAULT_SOURCE,
  DiagramFiles,
  DiagramFilesError,
  parseDiagramFilesSources,
  type DiagramFilesErrorKind,
} from "./diagram-files.ts"
import { ViewerFiles } from "./viewer-files.ts"
import { resolveDiagramEngineSpec } from "./viewer-diagram-engine-spec.ts"

const fileLogger = new Logger("server/lambda")

/** The fields read from a function URL / HTTP API event, or from a load balancer one. */
export interface LambdaEvent {
  readonly rawPath?: string
  readonly rawQueryString?: string
  readonly requestContext?: { readonly http?: { readonly method: string } }
  readonly httpMethod?: string
  readonly path?: string
  /** Load balancer: the values are still URL-encoded. */
  readonly queryStringParameters?: Record<string, string>
  readonly headers?: Record<string, string>
}

export interface LambdaResponse {
  readonly statusCode: number
  readonly headers: Record<string, string>
  readonly body: string
  readonly isBase64Encoded: boolean
}

const CONTENT_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
}

const STATUS: Record<DiagramFilesErrorKind, number> = {
  "invalid-name": 400,
  "forbidden-source": 403,
  "not-found": 404,
  unreachable: 502,
}

interface Reply {
  readonly status: number
  readonly type: string
  readonly body: Buffer
  readonly cache?: string
}

const json = (value: unknown, status = 200): Reply => ({
  status,
  type: CONTENT_TYPES[".json"],
  body: Buffer.from(JSON.stringify(value)),
})

const NOT_FOUND = () => json({ error: "Not found" }, 404)

/**
 * Builds the handler of a deployment.
 *
 * @param root - Folder holding `public/`, `models/` and `data/`.
 * @param env - Environment variables of the function.
 */
export function createHandler(root: string, env: NodeJS.ProcessEnv) {
  const sources = parseDiagramFilesSources(env.SNAPSHOTS_LOCATIONS)
  const s3 = {
    profile: env.DIAGRAM_FILES_AWS_PROFILE?.trim() || undefined,
    region: env.DIAGRAM_FILES_AWS_REGION?.trim() || env.AWS_REGION,
  }
  const snapshots = new DiagramFiles(sources, root, s3)
  const viewerFiles = new ViewerFiles(env, root, s3, { readOnly: true })
  const publicDir = join(root, "public")
  let spec: Promise<unknown> | undefined

  const diagramEngineSpec = async () => {
    const configDir = join(root, "models", "defaults")
    const defaults = (await readdir(configDir))
      .filter((f) => f.startsWith("viewer-diagram-engine-spec."))
      .sort()
      .map((f) => join(configDir, f))
    const overrides = (env.VIEWER_SPECS_OVERRIDES ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
    // the file of the folder extends the built-in configuration: this one alone when there is none
    const file = await viewerFiles.specFile()
    return resolveDiagramEngineSpec(
      [...(file ? [file] : defaults), ...overrides],
      join(root, "models", "viewer-diagram-engine-spec.schema.json")
    )
  }

  const staticFile = async (path: string): Promise<Reply> => {
    const file = resolve(publicDir, `.${path === "/" ? "/index.html" : path}`)
    // `..` segments must not lead out of the public folder
    if (!file.startsWith(publicDir + sep)) return NOT_FOUND()
    try {
      const type = CONTENT_TYPES[extname(file)] ?? "application/octet-stream"
      // the built assets are named after their content
      const cache = path.startsWith("/assets/") ? "public, max-age=31536000, immutable" : undefined
      return { status: 200, type, body: await readFile(file), cache }
    } catch {
      return NOT_FOUND()
    }
  }

  const route = async (path: string, query: URLSearchParams): Promise<Reply> => {
    const [, first, ...rest] = path.split("/")
    const name = decodeURIComponent(rest.join("/"))

    if (path === "/viewer-diagram-engine-spec.json") {
      // a failure is not kept: the next request resolves the configuration again
      spec ??= diagramEngineSpec().catch((err) => {
        spec = undefined
        throw err
      })
      return json(await spec)
    }
    if (path === "/locations.json") {
      return json({ ...viewerFiles.locations(), snapshots: sources })
    }
    if (first === "snapshots") {
      if (!name) return json(await snapshots.list())
      const content = await snapshots.open(query.get("source") ?? DEFAULT_SOURCE, name)
      return { status: 200, type: CONTENT_TYPES[".json"], body: await buffer(content) }
    }
    if (first === "diagram-configurations") {
      if (!name) return json(await viewerFiles.listDiagramConfigurations())
      const content = await viewerFiles.readDiagramConfiguration(
        name,
        query.get("source") ?? undefined
      )
      if (content === undefined) return NOT_FOUND()
      return { status: 200, type: CONTENT_TYPES[".json"], body: Buffer.from(content) }
    }
    if (first === "processed") {
      const result = await viewerFiles.readResult(name)
      if (result === undefined) return NOT_FOUND()
      return { status: 200, type: CONTENT_TYPES[".json"], body: Buffer.from(result) }
    }
    if (path === "/settings.json") return json(await viewerFiles.settings())
    return staticFile(path)
  }

  return async (event: LambdaEvent): Promise<LambdaResponse> => {
    const method = event.requestContext?.http?.method ?? event.httpMethod ?? "GET"
    const path = event.rawPath ?? event.path ?? "/"
    const query = new URLSearchParams(
      event.rawQueryString ??
        Object.entries(event.queryStringParameters ?? {})
          .map(([k, v]) => `${k}=${v}`)
          .join("&")
    )

    let reply: Reply
    try {
      reply =
        method === "GET" || method === "HEAD"
          ? await route(path, query)
          : json({ error: "This deployment is read-only" }, 405)
    } catch (err) {
      const known = err instanceof DiagramFilesError
      fileLogger.warn("Request failed", { path, err })
      reply = json(
        { error: known ? err.message : "Internal error" },
        known ? STATUS[err.kind] : err instanceof URIError ? 400 : 500
      )
    }

    // compressed to stay under the response size limits (1 MB behind a load balancer)
    const compress = /\bgzip\b/.test(event.headers?.["accept-encoding"] ?? "")
    const body = compress ? gzipSync(reply.body) : reply.body
    return {
      statusCode: reply.status,
      headers: {
        "content-type": reply.type,
        "cache-control": reply.cache ?? "no-store",
        "x-content-type-options": "nosniff",
        vary: "accept-encoding",
        ...(compress ? { "content-encoding": "gzip" } : {}),
      },
      body: method === "HEAD" ? "" : body.toString("base64"),
      isBase64Encoded: true,
    }
  }
}

let handle: ReturnType<typeof createHandler> | undefined

/** Entry point of the Lambda function: `index.handler`. */
export async function handler(event: LambdaEvent): Promise<LambdaResponse> {
  handle ??= createHandler(dirname(fileURLToPath(import.meta.url)), process.env)
  return handle(event)
}
