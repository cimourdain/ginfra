/**
 * Guard of the dev server endpoints (Node only: never import it from `src/`).
 */
import type { IncomingMessage, ServerResponse } from "node:http"
import { isIP } from "node:net"
import type { ServerOptions } from "vite"
import { Logger } from "../../core/src/utils/logger.ts"

const fileLogger = new Logger("server/request-guard")

/** The `server` options of Vite that decide which `Host` headers are accepted. */
export type HostOptions = Pick<ServerOptions, "allowedHosts" | "host">

/** Why a request is refused: the response status and its error message. */
interface Refusal {
  readonly status: 403 | 415
  readonly error: string
}

const CROSS_SITE: Refusal = { status: 403, error: "Cross-site request refused" }

/**
 * Applies the rules of Vite's `Host` check (against DNS rebinding). Vite runs its own check after
 * the middlewares added by `configureServer`, so it does not protect the application endpoints.
 *
 * @param host - `Host` header of the request, with its optional port.
 * @param options - `server` options of the resolved Vite config.
 * @returns Whether the host is an IP address, a localhost name or one allowed by the config.
 */
function isAllowedHost(host: string, options: HostOptions): boolean {
  if (options.allowedHosts === true) return true
  if (host.startsWith("[")) return isIP(host.slice(1, host.indexOf("]"))) === 6
  const hostname = host.split(":")[0]
  if (isIP(hostname) === 4 || hostname === "localhost" || hostname.endsWith(".localhost")) {
    return true
  }
  if (hostname === options.host) return true
  return (options.allowedHosts ?? []).some((allowed) =>
    allowed.startsWith(".")
      ? hostname === allowed.slice(1) || hostname.endsWith(allowed)
      : hostname === allowed
  )
}

/**
 * Tells whether an `Origin` header names the same host (and port) as the `Host` header.
 *
 * @param origin - `Origin` header; opaque origins (`null`) never match.
 * @param host - `Host` header of the request.
 */
function isSameHost(origin: string, host: string): boolean {
  try {
    return new URL(origin).host === host.toLowerCase()
  } catch {
    fileLogger.debug("Unparsable Origin header", { origin })
    return false
  }
}

/**
 * Decides whether a request to an application endpoint must be refused.
 *
 * @returns The refusal, or `undefined` when the request is accepted.
 */
function findRefusal(req: IncomingMessage, options: HostOptions): Refusal | undefined {
  const { host, origin } = req.headers
  if (!host || !isAllowedHost(host, options)) {
    return { status: 403, error: "Host not allowed (see server.allowedHosts)" }
  }
  const fetchSite = req.headers["sec-fetch-site"]
  if (fetchSite === "cross-site" || fetchSite === "same-site") return CROSS_SITE
  if (origin !== undefined && !isSameHost(origin, host)) return CROSS_SITE
  const mediaType = req.headers["content-type"]?.split(";")[0].trim().toLowerCase()
  // A JSON content type is not a "simple" request: browsers send a CORS preflight first.
  if ((req.method === "POST" || req.method === "PUT") && mediaType !== "application/json") {
    return { status: 415, error: "Content-Type must be application/json" }
  }
  return undefined
}

/**
 * Refuses the requests another website could make a browser send to an application endpoint.
 * Requests without `Origin` nor `Sec-Fetch-Site` (curl, scripts) are accepted.
 *
 * Every middleware of an application endpoint must call it first, and stop when it returns `false`.
 *
 * @param req - Incoming request.
 * @param res - Response, ended here with a JSON `{ error }` body when the request is refused.
 * @param options - `server` options of the resolved Vite config.
 * @returns `true` when the request may be handled.
 */
export function guardRequest(
  req: IncomingMessage,
  res: ServerResponse,
  options: HostOptions
): boolean {
  fileLogger.debug("Checking request", { method: req.method, url: req.url })
  const refusal = findRefusal(req, options)
  if (!refusal) return true
  fileLogger.warn("Request refused", {
    reason: refusal.error,
    method: req.method,
    url: req.url,
    host: req.headers.host,
    origin: req.headers.origin,
  })
  res.statusCode = refusal.status
  res.setHeader("Content-Type", "application/json")
  res.end(JSON.stringify({ error: refusal.error }))
  return false
}
