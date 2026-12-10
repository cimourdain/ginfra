/**
 * Helpers on the configuration files which extend each other (`extends`, see `resolveExtends` of the
 * core). Node only: never import it from `src/`.
 */
import { existsSync } from "node:fs"
import { readFile } from "node:fs/promises"
import { createS3Connection, type S3Connection, type S3Settings } from "./diagram-files.ts"

export { leafFiles } from "../../core/src/config-loader.ts"

export const isUrl = (path: string) => /^[a-z][a-z0-9+.-]*:\/\//i.test(path)

/** Reads and writes the files of the viewer, wherever they are: local, `s3://` or HTTP. */
export class FileAccess {
  readonly #settings: S3Settings
  #connection: Promise<S3Connection> | undefined

  constructor(settings: S3Settings) {
    this.#settings = settings
  }

  #connect(): Promise<S3Connection> {
    this.#connection ??= createS3Connection(this.#settings)
    return this.#connection
  }

  #s3Object(path: string) {
    const url = new URL(path)
    return { Bucket: url.hostname, Key: decodeURIComponent(url.pathname.slice(1)) }
  }

  /** @returns The text of a file. */
  read = async (path: string): Promise<string> => {
    if (path.startsWith("s3://")) {
      try {
        const { client, sdk } = await this.#connect()
        const object = await client.send(new sdk.GetObjectCommand(this.#s3Object(path)))
        return (await object.Body?.transformToString()) ?? ""
      } catch (err) {
        this.#connection = undefined
        throw err
      }
    }
    if (isUrl(path)) {
      const res = await fetch(path, { signal: AbortSignal.timeout(10_000) })
      if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${path}`)
      return res.text()
    }
    return readFile(path, "utf-8")
  }

  /** Whether an `s3://` object or a local file exists. */
  async exists(path: string): Promise<boolean> {
    if (!path.startsWith("s3://")) return existsSync(path)
    try {
      const { client, sdk } = await this.#connect()
      await client.send(new sdk.HeadObjectCommand(this.#s3Object(path)))
      return true
    } catch (err) {
      if (err instanceof Error && ["NotFound", "NoSuchKey"].includes(err.name)) return false
      this.#connection = undefined
      throw err
    }
  }

  /** Writes an `s3://` object. */
  async writeS3(path: string, content: string): Promise<void> {
    try {
      const { client, sdk } = await this.#connect()
      await client.send(
        new sdk.PutObjectCommand({
          ...this.#s3Object(path),
          Body: content,
          ContentType: "application/json",
        })
      )
    } catch (err) {
      this.#connection = undefined
      throw err
    }
  }
}
