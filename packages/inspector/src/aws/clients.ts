type ClientConstructor<C> = new (config: { region: string; [key: string]: unknown }) => C

const cache = new Map<string, unknown>()

/** One SDK client per service and region, created on first use. The profile comes from `AWS_PROFILE`. */
export function client<C>(Ctor: ClientConstructor<C>, region: string, config = {}): C {
  const key = `${Ctor.name}|${region}`
  if (!cache.has(key)) cache.set(key, new Ctor({ region, maxAttempts: 6, ...config }))
  return cache.get(key) as C
}
