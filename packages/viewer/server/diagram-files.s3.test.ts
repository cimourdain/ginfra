/**
 * Tests of the S3 diagram files sources against LocalStack (`make test-s3`). They never reach AWS:
 * a non-local endpoint is refused and the AWS files of the machine are not read. LocalStack does
 * not enforce IAM, so the permissions an S3 source needs are not tested.
 */
import assert from "node:assert/strict"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { Readable } from "node:stream"
import { text } from "node:stream/consumers"
import { after, before, describe, it } from "node:test"
import {
  CreateBucketCommand,
  DeleteBucketCommand,
  DeleteObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3"
import {
  DiagramFiles,
  DiagramFilesError,
  S3Provider,
  type DiagramFilesErrorKind,
} from "./diagram-files.ts"

/** Hosts which are this machine; `localhost.localstack.cloud` resolves to 127.0.0.1. */
const LOCAL_HOSTS = /^(localhost|127\.0\.0\.1|([a-z0-9-]+\.)*localhost\.localstack\.cloud)$/

const REGION = "eu-west-1"
const BUCKET = `diagram-files-test-${process.pid}`
const SOURCE = `s3://${BUCKET}/prod`
const PROFILE = "localstack-test"

/** Objects of the bucket, by key. Only the `.json` ones directly in a source are listed. */
const OBJECTS: Readonly<Record<string, string>> = {
  "prod/2026-01-01.json": '{"name":"older"}',
  "prod/2026-02-01.json": '{"name":"newer"}',
  "prod/notes.txt": "not a snapshot",
  "prod/sub/hidden.json": '{"name":"hidden"}',
  "prod-old/sibling.json": '{"name":"sibling"}',
  "root.json": '{"name":"root"}',
}

/** More objects than one `ListObjectsV2` page holds (1000). */
const PAGED_NAMES = Array.from({ length: 1005 }, (_, i) => `${String(i).padStart(4, "0")}.json`)

/**
 * Isolates the process from the AWS configuration of the machine and points the SDK to LocalStack.
 *
 * @param folder - Folder receiving the AWS config file of the tests.
 * @throws {Error} When the endpoint is not a local one.
 */
async function useLocalStack(folder: string): Promise<void> {
  const endpoint = process.env.AWS_ENDPOINT_URL_S3
  if (!endpoint || !LOCAL_HOSTS.test(new URL(endpoint).hostname)) {
    throw new Error(
      `AWS_ENDPOINT_URL_S3 must be a local LocalStack endpoint, got "${endpoint ?? ""}" ` +
        "(run `make test-s3`)"
    )
  }
  for (const name of Object.keys(process.env)) {
    if (name.startsWith("AWS_") && name !== "AWS_ENDPOINT_URL_S3") delete process.env[name]
  }
  const config = join(folder, "config")
  await writeFile(
    config,
    `[profile ${PROFILE}]\nregion = ${REGION}\naws_access_key_id = test\n` +
      "aws_secret_access_key = test\n"
  )
  Object.assign(process.env, {
    AWS_CONFIG_FILE: config,
    AWS_SHARED_CREDENTIALS_FILE: join(folder, "no-credentials"),
    AWS_ACCESS_KEY_ID: "test",
    AWS_SECRET_ACCESS_KEY: "test",
    AWS_EC2_METADATA_DISABLED: "true",
  })
}

/** Checks that an error is a `DiagramFilesError` of a kind, with a message matching a pattern. */
const failsWith =
  (kind: DiagramFilesErrorKind, message: RegExp) =>
  (err: unknown): boolean => {
    assert.ok(err instanceof DiagramFilesError, String(err))
    assert.equal(err.kind, kind)
    assert.match(err.message, message)
    return true
  }

/** Reads the whole content of an opened diagram file. */
const read = async (stream: Promise<Readable>): Promise<string> => text(await stream)

describe("S3 diagram files sources", () => {
  let folder: string
  let client: S3Client | undefined

  /** The S3 source of the tests, with the region given as `DIAGRAM_FILES_AWS_REGION`. */
  const provider = (source = SOURCE) => new S3Provider(source, { region: REGION })

  before(async () => {
    folder = await mkdtemp(join(tmpdir(), "diagram-files-s3-"))
    await useLocalStack(folder)
    client = new S3Client({ region: REGION })
    await client.send(
      new CreateBucketCommand({
        Bucket: BUCKET,
        CreateBucketConfiguration: { LocationConstraint: REGION },
      })
    )
    const objects = [
      ...Object.entries(OBJECTS),
      ...PAGED_NAMES.map((name) => [`paged/${name}`, "{}"]),
    ]
    // in batches, not to open a thousand connections at once
    for (let i = 0; i < objects.length; i += 50) {
      await Promise.all(
        objects
          .slice(i, i + 50)
          .map(([Key, Body]) => client?.send(new PutObjectCommand({ Bucket: BUCKET, Key, Body })))
      )
    }
  })

  after(async () => {
    if (client) {
      let page
      do {
        page = await client.send(new ListObjectsV2Command({ Bucket: BUCKET }))
        for (const { Key } of page.Contents ?? []) {
          await client.send(new DeleteObjectCommand({ Bucket: BUCKET, Key }))
        }
      } while (page.IsTruncated)
      await client.send(new DeleteBucketCommand({ Bucket: BUCKET }))
      client.destroy()
    }
    await rm(folder, { recursive: true, force: true })
  })

  it("lists the .json objects directly under the prefix, latest first", async () => {
    assert.deepEqual(await provider().list(), ["2026-02-01.json", "2026-01-01.json"])
  })

  it("reads a prefix written with a trailing slash the same way", async () => {
    assert.deepEqual(await provider(`${SOURCE}/`).list(), await provider().list())
  })

  it("lists the root of a bucket without its prefixes", async () => {
    assert.deepEqual(await provider(`s3://${BUCKET}`).list(), ["root.json"])
  })

  it("lists every page of a large prefix", async () => {
    const names = await provider(`s3://${BUCKET}/paged`).list()
    assert.deepEqual(names, [...PAGED_NAMES].reverse())
  })

  it("lists nothing for a prefix without objects", async () => {
    assert.deepEqual(await provider(`s3://${BUCKET}/empty`).list(), [])
  })

  it("opens an object with its content", async () => {
    assert.equal(await read(provider().open("2026-02-01.json")), OBJECTS["prod/2026-02-01.json"])
  })

  it("reports a missing object as not found", async () => {
    await assert.rejects(provider().open("missing.json"), failsWith("not-found", /missing\.json/))
  })

  it("refuses the names which are not a plain .json base name", async () => {
    for (const name of ["sub/hidden.json", "../root.json", "notes.txt"]) {
      await assert.rejects(provider().open(name), failsWith("invalid-name", /Invalid/))
    }
  })

  it("reports a missing bucket as unreachable", async () => {
    const missing = provider(`s3://${BUCKET}-missing/prod`)
    await assert.rejects(missing.list(), failsWith("unreachable", /no such bucket/))
    await assert.rejects(missing.open("a.json"), failsWith("unreachable", /no such bucket/))
  })

  it("reports a source without a bucket name", async () => {
    await assert.rejects(provider("s3://").list(), failsWith("unreachable", /no bucket name/))
  })

  it("takes the credentials and the region of the configured profile", async () => {
    const { AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY } = process.env
    delete process.env.AWS_ACCESS_KEY_ID
    delete process.env.AWS_SECRET_ACCESS_KEY
    try {
      const names = await new S3Provider(SOURCE, { profile: PROFILE }).list()
      assert.equal(names.length, 2)
    } finally {
      Object.assign(process.env, { AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY })
    }
  })

  it("merges local and S3 sources and reports the one which fails", async () => {
    const local = join(folder, "local")
    const missing = `s3://${BUCKET}-missing`
    const files = new DiagramFiles([local, SOURCE, missing], folder, { region: REGION })
    await mkdir(local)
    await writeFile(join(local, "2026-01-15.json"), "{}")

    const listing = await files.list()
    assert.deepEqual(listing.files, [
      { source: SOURCE, name: "2026-02-01.json" },
      { source: local, name: "2026-01-15.json" },
      { source: SOURCE, name: "2026-01-01.json" },
    ])
    assert.deepEqual(
      listing.errors.map(({ source }) => source),
      [missing]
    )
    assert.equal(await read(files.open(SOURCE, "2026-01-01.json")), '{"name":"older"}')
    await assert.rejects(
      files.open(`s3://${BUCKET}`, "root.json"),
      failsWith("forbidden-source", /not configured/)
    )
  })
})
