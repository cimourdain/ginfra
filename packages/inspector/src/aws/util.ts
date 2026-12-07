import type { Candidate, Context, SnapshotResource, Tags } from "./types.js"

/** Copy of an SDK output as plain JSON: dates become ISO strings, `$metadata` and `undefined` are dropped. */
export function plain<T = Record<string, unknown>>(value: unknown): T {
  if (value === undefined || value === null) return {} as T
  const copy = JSON.parse(JSON.stringify(value)) as Record<string, unknown>
  delete copy.$metadata
  return copy as T
}

/** `plain` without some keys. */
export function without<T extends Record<string, unknown>>(
  value: unknown,
  ...keys: string[]
): Record<string, unknown> {
  const copy = plain<T>(value) as Record<string, unknown>
  for (const key of keys) delete copy[key]
  return copy
}

/** Tags from the `[{Key, Value}]` (or `[{key, value}]`) lists of the SDK. */
export function tagsOf(
  list: readonly { Key?: string; Value?: string; key?: string; value?: string }[] | undefined
): Tags {
  const tags: Tags = {}
  for (const t of list ?? []) {
    const key = t.Key ?? t.key
    if (key) tags[key] = t.Value ?? t.value ?? ""
  }
  return tags
}

/** Name of a resource: its `Name` tag, else the fallback. */
export const nameOf = (tags: Tags, fallback: string): string => tags.Name || fallback

/** Builds a candidate. `region` is left out of the attributes of global resources. */
export function candidate(
  ctx: Context,
  input: {
    arn: string
    type: string
    name: string
    attributes: Record<string, unknown>
    tags?: Tags
    region?: string | null
  } & Partial<Pick<Candidate, "inheritFrom" | "refs" | "pullable" | "expand">>
): Candidate {
  const region = input.region === undefined ? ctx.region : input.region
  const resource: SnapshotResource = {
    id: input.arn,
    arn: input.arn,
    type: input.type,
    name: input.name,
    attributes: {
      ...input.attributes,
      accountId: ctx.accountId,
      ...(region ? { region } : {}),
    },
  }
  return {
    resource,
    tags: input.tags ?? {},
    inheritFrom: input.inheritFrom,
    refs: input.refs,
    pullable: input.pullable,
    expand: input.expand,
  }
}

/** Runs `fn` on every item, `limit` at a time, keeping the order of the items. */
export async function mapLimit<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const out = new Array<R>(items.length)
  let next = 0
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++
      out[i] = await fn(items[i], i)
    }
  })
  await Promise.all(workers)
  return out
}

/** Every item of a paginated SDK call: `page` gets the token of the previous page. */
export async function paginate<Item>(
  page: (token?: string) => Promise<{ items?: Item[]; next?: string }>
): Promise<Item[]> {
  const all: Item[] = []
  let token: string | undefined
  do {
    const { items = [], next } = await page(token)
    all.push(...items)
    token = next
  } while (token)
  return all
}

/** Whether an SDK error is a given error name (e.g. `NoSuchTagSet`). */
export function isError(error: unknown, ...names: string[]): boolean {
  const name = (error as { name?: string } | undefined)?.name
  return !!name && names.includes(name)
}

/** The value of an ARN field (`arn:partition:service:region:account:resource`). */
export function arnPart(arn: string, index: 3 | 4 | 5): string {
  return arn.split(":").slice(index).join(":").split(":")[0] ?? ""
}

/** Parses the JSON an AWS API returns as a string (policies), or keeps the text. */
export function parseJson(text: string | undefined): unknown {
  if (!text) return undefined
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

/** IAM returns policy documents URL-encoded. */
export function decodePolicyDocument(document: string | undefined): unknown {
  if (!document) return undefined
  const text =
    document.startsWith("%") || document.includes("%7B") ? decodeURIComponent(document) : document
  return parseJson(text)
}
