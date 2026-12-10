/**
 * Providers of the diagram files (snapshots) served by the dev server (Node only: never import it
 * from `src/`).
 */
import { open, readdir, stat } from "node:fs/promises"
import { basename, extname, isAbsolute, join, relative, resolve } from "node:path"
import { Readable } from "node:stream"
import type { S3Client } from "@aws-sdk/client-s3"
import { Logger } from "../../core/src/utils/logger.ts"

const fileLogger = new Logger("server/diagram-files")

/**
 * The source used when `SNAPSHOTS_LOCATIONS` names none, and the one meant by a request which names
 * none.
 */
export const DEFAULT_SOURCE = "data/snapshots"

const S3_SCHEME = "s3://"

/**
 * Parses a comma-separated list of locations, such as `SNAPSHOTS_LOCATIONS`.
 *
 * @param value - Value of the variable, `undefined` when unset.
 * @param fallback - Entry meant when the value names none (default: that of the snapshots).
 * @returns The entries as written, trimmed and without the empty ones.
 */
export function parseDiagramFilesSources(
  value: string | undefined,
  fallback: string = DEFAULT_SOURCE
): readonly string[] {
  fileLogger.debug("Parsing the diagram files sources", { value })
  const entries = (value ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean)
  const sources = entries.length ? entries : [fallback]
  fileLogger.debug(`Found ${sources.length} diagram files source(s)`, { sources })
  return sources
}

/** Lists and reads the diagram files of one source. */
export interface DiagramFilesProvider {
  /**
   * @returns The file names of the source, latest first (sorted by name).
   * @throws {DiagramFilesError} `unreachable` when the source cannot be read.
   */
  list(): Promise<string[]>
  /**
   * @param name - File name, as returned by `list`.
   * @returns The content of the file.
   * @throws {DiagramFilesError} `invalid-name`, `not-found` or `unreachable`.
   */
  open(name: string): Promise<Readable>
}

/** What went wrong in a provider; the middleware maps it to an HTTP status. */
export type DiagramFilesErrorKind =
  "invalid-name" | "forbidden-source" | "not-found" | "unreachable"

/** Error of a diagram files provider. */
export class DiagramFilesError extends Error {
  // not a parameter property: the tests run this file with the type stripping of Node
  readonly kind: DiagramFilesErrorKind

  /**
   * @param kind - What went wrong.
   * @param message - Message returned to the browser.
   */
  constructor(kind: DiagramFilesErrorKind, message: string) {
    super(message)
    this.kind = kind
    this.name = "DiagramFilesError"
  }
}

/** Error codes of the file system meaning that there is no such file. */
const MISSING_CODES: readonly string[] = ["ENOENT", "ENOTDIR", "ENAMETOOLONG", "ELOOP"]

/** The `code` of a Node system error (e.g. `ENOENT`), or the error as text. */
const errorCode = (err: unknown): string =>
  err instanceof Error && "code" in err ? String(err.code) : String(err)

/** A diagram file name is a plain base name with the `.json` extension. */
const isValidName = (name: string): boolean =>
  basename(name) === name &&
  !/[/\\\0]/.test(name) &&
  !name.includes("..") &&
  extname(name) === ".json"

/** The error of a file which a source does not hold. */
const notFound = (name: string): DiagramFilesError =>
  new DiagramFilesError("not-found", `Snapshot "${name}" not found`)

/** The error of a file name which could designate anything else than a diagram file. */
const invalidName = (): DiagramFilesError =>
  new DiagramFilesError("invalid-name", "Invalid snapshot file name")

/** The `.json` regular files directly in a local folder (not recursive). */
export class LocalFolderProvider implements DiagramFilesProvider {
  readonly #folder: string
  readonly #logger: Logger

  /** @param folder - Path of the folder holding the diagram files. */
  constructor(folder: string) {
    this.#folder = resolve(folder)
    this.#logger = fileLogger.getSubLogger(this.constructor.name)
  }

  async list(): Promise<string[]> {
    this.#logger.debug(`Listing the diagram files of ${this.#folder}`)
    let entries: string[]
    try {
      entries = await readdir(this.#folder)
    } catch (err) {
      this.#logger.error("Could not list the folder", { folder: this.#folder, err })
      throw new DiagramFilesError(
        "unreachable",
        `Could not reach ${this.#folder}: ${errorCode(err)}`
      )
    }
    const names = await Promise.all(
      entries.filter(isValidName).map(async (name) => {
        // An entry which cannot be inspected (e.g. a broken symlink) is not listed.
        const stats = await stat(join(this.#folder, name)).catch(() => undefined)
        return stats?.isFile() ? name : undefined
      })
    )
    const files = names
      .filter((name) => name !== undefined)
      .sort()
      .reverse()
    this.#logger.debug(`Found ${files.length} diagram file(s)`)
    return files
  }

  async open(name: string): Promise<Readable> {
    this.#logger.debug("Opening a diagram file", { folder: this.#folder, name })
    const path = this.#resolve(name)
    try {
      // Checked before opening: opening a named pipe would block until something writes to it.
      if ((await stat(path)).isFile()) return (await open(path, "r")).createReadStream()
    } catch (err) {
      if (!MISSING_CODES.includes(errorCode(err))) {
        this.#logger.error("Could not read the file", { path, err })
        throw new DiagramFilesError("unreachable", `Could not reach ${path}: ${errorCode(err)}`)
      }
    }
    // A missing folder is an unreachable source, not a missing file.
    await this.#checkFolder()
    this.#logger.error("No such diagram file", { path })
    throw notFound(name)
  }

  /** @throws {DiagramFilesError} `unreachable` when the folder is not a reachable directory. */
  async #checkFolder(): Promise<void> {
    let reason: string
    try {
      if ((await stat(this.#folder)).isDirectory()) return
      reason = "ENOTDIR"
    } catch (err) {
      reason = errorCode(err)
    }
    this.#logger.error("Could not reach the folder", { folder: this.#folder, reason })
    throw new DiagramFilesError("unreachable", `Could not reach ${this.#folder}: ${reason}`)
  }

  /**
   * @returns The path of a file of the folder.
   * @throws {DiagramFilesError} `invalid-name` when the name could designate anything else.
   */
  #resolve(name: string): string {
    const path = resolve(this.#folder, name)
    const fromFolder = relative(this.#folder, path)
    if (!isValidName(name) || fromFolder.startsWith("..") || isAbsolute(fromFolder)) {
      this.#logger.error("Invalid diagram file name", { folder: this.#folder, name })
      throw invalidName()
    }
    return path
  }
}

/** AWS settings of the S3 sources, from the environment of the dev server. */
export interface S3Settings {
  /** `DIAGRAM_FILES_AWS_PROFILE`; unset, the default credential chain is used. */
  readonly profile?: string
  /** `DIAGRAM_FILES_AWS_REGION`; unset, the SDK takes the region of the profile. */
  readonly region?: string
}

/**
 * Network limits, so that an unreachable S3 does not hold the list of the other sources for long
 * (about 10 seconds at most with `S3_MAX_ATTEMPTS`).
 */
const S3_MAX_ATTEMPTS = 2
const S3_TIMEOUTS = {
  connectionTimeout: 3_000,
  requestTimeout: 5_000,
  throwOnRequestTimeout: true,
  socketTimeout: 30_000,
} as const

/** An S3 client and the module providing its commands (the SDK is loaded on demand). */
export interface S3Connection {
  readonly client: S3Client
  readonly sdk: typeof import("@aws-sdk/client-s3")
}

const NO_BUCKET = "No bucket name"

/** Network error codes of Node. */
const NETWORK_CODES: readonly string[] = [
  "EAI_AGAIN",
  "ECONNREFUSED",
  "ECONNRESET",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "ENOTFOUND",
  "EPIPE",
  "ETIMEDOUT",
]

/**
 * Describes an S3 failure for the browser. The messages of the SDK are never copied: some quote
 * the credential configuration (e.g. the command of a `credential_process`) or the IAM identity.
 *
 * @param err - Error thrown by the SDK.
 * @returns A short reason without anything secret.
 */
function s3Reason(err: unknown): string {
  if (!(err instanceof Error)) return "unknown error"
  const code = errorCode(err)
  switch (err.name) {
    case "CredentialsProviderError":
    case "TokenProviderError":
      return "no valid AWS credentials (see the dev server log)"
    case "ExpiredToken":
    case "TokenRefreshRequired":
      return "the AWS credentials have expired"
    case "InvalidAccessKeyId":
    case "InvalidToken":
    case "SignatureDoesNotMatch":
      return `the AWS credentials were rejected (${err.name})`
    case "AccessDenied":
      return "access denied"
    case "NoSuchBucket":
      return "no such bucket"
    case "TimeoutError":
      return "network timeout"
  }
  if (NETWORK_CODES.includes(code)) return `network error (${code})`
  // the region comes from the profile, so a mistyped profile name ends up here too
  if (err.message === "Region is missing") {
    return "no AWS region (check the profile name, or set DIAGRAM_FILES_AWS_REGION)"
  }
  if (err.message === NO_BUCKET) return "no bucket name"
  return `${err.name} (see the dev server log)`
}

/** The `.json` objects directly under `s3://<bucket>/<prefix>` (not recursive). */
export class S3Provider implements DiagramFilesProvider {
  readonly #source: string
  readonly #bucket: string
  readonly #prefix: string
  readonly #settings: S3Settings
  readonly #logger: Logger
  #connection: Promise<S3Connection> | undefined

  /**
   * @param source - `s3://<bucket>/<prefix>` entry; the prefix may be empty (bucket root).
   * @param settings - AWS profile and region to use.
   */
  constructor(source: string, settings: S3Settings) {
    const [bucket, ...path] = source.slice(S3_SCHEME.length).split("/")
    const prefix = path.join("/")
    this.#source = source
    this.#bucket = bucket
    this.#prefix = prefix && !prefix.endsWith("/") ? `${prefix}/` : prefix
    this.#settings = settings
    this.#logger = fileLogger.getSubLogger(this.constructor.name)
  }

  async list(): Promise<string[]> {
    this.#logger.debug(`Listing the diagram files of ${this.#source}`)
    const names: string[] = []
    try {
      const { client, sdk } = await this.#connect()
      let token: string | undefined
      do {
        const page = await client.send(
          new sdk.ListObjectsV2Command({
            Bucket: this.#bucket,
            Prefix: this.#prefix,
            Delimiter: "/",
            ContinuationToken: token,
          })
        )
        for (const { Key } of page.Contents ?? []) {
          const name = Key?.slice(this.#prefix.length)
          if (name && isValidName(name)) names.push(name)
        }
        token = page.IsTruncated ? page.NextContinuationToken : undefined
      } while (token)
    } catch (err) {
      throw this.#unreachable(err)
    }
    this.#logger.debug(`Found ${names.length} diagram file(s)`)
    return names.sort().reverse()
  }

  async open(name: string): Promise<Readable> {
    this.#logger.debug("Opening a diagram file", { source: this.#source, name })
    if (!isValidName(name)) {
      this.#logger.error("Invalid diagram file name", { source: this.#source, name })
      throw invalidName()
    }
    let body: unknown
    try {
      const { client, sdk } = await this.#connect()
      const object = await client.send(
        new sdk.GetObjectCommand({ Bucket: this.#bucket, Key: `${this.#prefix}${name}` })
      )
      body = object.Body
    } catch (err) {
      if (err instanceof Error && err.name === "NoSuchKey") {
        this.#logger.error("No such diagram file", { source: this.#source, name })
        throw notFound(name)
      }
      throw this.#unreachable(err)
    }
    // In Node the body of an object is a readable stream.
    if (body instanceof Readable) return body
    throw this.#unreachable(new Error("The object has no readable body"))
  }

  /**
   * Logs a failure and forgets the client, so that the next request reads the credentials again.
   *
   * @returns The `unreachable` error to throw.
   */
  #unreachable(err: unknown): DiagramFilesError {
    this.#logger.error("Could not reach the S3 source", { source: this.#source, err })
    this.#connection = undefined
    return new DiagramFilesError("unreachable", `Could not reach ${this.#source}: ${s3Reason(err)}`)
  }

  /** @returns The connection of the source, created on the first request. */
  #connect(): Promise<S3Connection> {
    this.#connection ??= this.#createConnection()
    return this.#connection
  }

  /**
   * Loads the AWS SDK and creates a client. Credentials come from the configured profile, or else
   * from the default chain; the credential files are read again for every new client.
   *
   * @throws {Error} When the entry names no bucket.
   */
  async #createConnection(): Promise<S3Connection> {
    if (!this.#bucket) {
      this.#logger.error("No bucket in the S3 source", { source: this.#source })
      throw new Error(NO_BUCKET)
    }
    this.#logger.debug("Creating an S3 client", { source: this.#source })
    return createS3Connection(this.#settings)
  }
}

/**
 * Loads the AWS SDK and creates a client. Credentials come from the configured profile, or else from
 * the default chain; the credential files are read again for every new client.
 */
export async function createS3Connection(settings: S3Settings): Promise<S3Connection> {
  const [sdk, { fromIni, fromNodeProviderChain }] = await Promise.all([
    import("@aws-sdk/client-s3"),
    import("@aws-sdk/credential-providers"),
  ])
  const { profile, region } = settings
  const client = new sdk.S3Client({
    // `profile` also selects where the region is read from when none is given.
    profile,
    region,
    credentials: profile
      ? fromIni({ profile, ignoreCache: true })
      : fromNodeProviderChain({ ignoreCache: true }),
    followRegionRedirects: true,
    maxAttempts: S3_MAX_ATTEMPTS,
    requestHandler: S3_TIMEOUTS,
  })
  return { client, sdk }
}

/** A source which no provider can read: every request fails with the same reason. */
class UnsupportedProvider implements DiagramFilesProvider {
  readonly #source: string
  readonly #logger: Logger

  /** @param source - Entry with an unknown URL scheme. */
  constructor(source: string) {
    this.#source = source
    this.#logger = fileLogger.getSubLogger(this.constructor.name)
  }

  async list(): Promise<string[]> {
    return this.#fail()
  }

  async open(_name: string): Promise<Readable> {
    return this.#fail()
  }

  /** @throws {DiagramFilesError} Always, `unreachable`. */
  #fail(): never {
    this.#logger.error("Unsupported diagram files source", { source: this.#source })
    throw new DiagramFilesError(
      "unreachable",
      `Could not reach ${this.#source}: unsupported source (use a local folder or s3://)`
    )
  }
}

/** A diagram file: the source holding it (entry as configured) and its name. */
export interface DiagramFileRef {
  readonly source: string
  readonly name: string
}

/** Why a source could not be listed. */
export interface DiagramSourceError {
  readonly source: string
  readonly error: string
}

/** The files of all the sources, and the errors of those which could not be listed. */
export interface DiagramFilesListing {
  readonly files: readonly DiagramFileRef[]
  readonly errors: readonly DiagramSourceError[]
}

/** The diagram files of all the configured sources. Nothing else can be read through it. */
export class DiagramFiles {
  readonly #providers: ReadonlyMap<string, DiagramFilesProvider>
  readonly #logger: Logger

  /**
   * @param sources - Configured entries, as returned by `parseDiagramFilesSources`.
   * @param projectRoot - Folder the relative local entries are resolved against.
   * @param s3 - AWS settings of the S3 entries.
   */
  constructor(sources: readonly string[], projectRoot: string, s3: S3Settings) {
    this.#logger = fileLogger.getSubLogger(this.constructor.name)
    this.#providers = new Map(
      sources.map((source): [string, DiagramFilesProvider] => {
        if (source.startsWith(S3_SCHEME)) return [source, new S3Provider(source, s3)]
        if (source.includes("://")) return [source, new UnsupportedProvider(source)]
        return [source, new LocalFolderProvider(resolve(projectRoot, source))]
      })
    )
  }

  /**
   * Lists every source; the failure of one does not hide the files of the others.
   *
   * @returns The files sorted by name, latest first, then in the order of the sources.
   */
  async list(): Promise<DiagramFilesListing> {
    this.#logger.debug(`Listing ${this.#providers.size} diagram files source(s)`)
    const errors: DiagramSourceError[] = []
    const perSource = await Promise.all(
      [...this.#providers].map(async ([source, provider]) => {
        try {
          return (await provider.list()).map((name) => ({ source, name }))
        } catch (err) {
          this.#logger.warn("Source not listed", { source, err })
          const known = err instanceof DiagramFilesError
          errors.push({ source, error: known ? err.message : `Could not reach ${source}` })
          return []
        }
      })
    )
    // The sort is stable: files of the same name stay in the order of their sources.
    const files = perSource
      .flat()
      .sort((a, b) => (a.name === b.name ? 0 : a.name < b.name ? 1 : -1))
    // The errors were collected as the sources failed: put them back in the configured order.
    const order = [...this.#providers.keys()]
    errors.sort((a, b) => order.indexOf(a.source) - order.indexOf(b.source))
    this.#logger.debug(`Found ${files.length} diagram file(s), ${errors.length} source error(s)`)
    return { files, errors }
  }

  /**
   * @param source - Entry holding the file; it must be one of the configured ones, as written.
   * @param name - File name, as returned by `list`.
   * @returns The content of the file, from this source only.
   * @throws {DiagramFilesError} `forbidden-source`, `invalid-name`, `not-found` or `unreachable`.
   */
  async open(source: string, name: string): Promise<Readable> {
    const provider = this.#providers.get(source)
    if (!provider) {
      this.#logger.error("Diagram files source not configured", { source, name })
      throw new DiagramFilesError("forbidden-source", `Source "${source}" is not configured`)
    }
    return provider.open(name)
  }
}
