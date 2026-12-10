import { GetCallerIdentityCommand, STSClient } from "@aws-sdk/client-sts"
import { client } from "./clients.js"
import { GLOBAL_COLLECTORS, REGIONAL_COLLECTORS } from "./collectors/index.js"
import { accountAlias } from "./collectors/iam.js"
import { selectResources } from "./select.js"
import type {
  AwsInspectionConfig,
  Candidate,
  Context,
  SnapshotResource,
  UnsupportedResource,
} from "./types.js"
import { listUnsupported } from "./unsupported.js"

/** The `result` of one inspection of the snapshot. */
export type InspectionResult = {
  generatedAt: string
  rootId: string
  resources: Record<string, SnapshotResource>
  /** Resources passing the tag filters which no collector fetches. */
  unsupported: UnsupportedResource[]
}

export type InspectionOptions = {
  /** Name of the account in the diagram, when the account has no alias. */
  accountName?: string
  log?: (message: string) => void
}

/**
 * Scans an AWS account and returns the `result` of a snapshot: the resources of the configured
 * regions and of the global services that pass the tag filters (see {@link selectResources}).
 *
 * The result holds resources, and references to those no collector fetches
 * (see {@link listUnsupported}). Collectors that fail (access denied, service not available in a
 * region) are reported as warnings and skipped.
 *
 * @param config - The inspection configuration (`awsClient`, `filters`).
 * @param options - Name of the account and logging.
 * @returns The result and the warnings.
 */
export async function inspectAws(
  config: AwsInspectionConfig,
  options: InspectionOptions = {}
): Promise<{ result: InspectionResult; warnings: string[] }> {
  const log = options.log ?? (() => {})
  const warnings: string[] = []
  const warn = (message: string) => {
    warnings.push(message)
    log(`  ! ${message}`)
  }

  const globalRegion = config.awsClient?.region ?? "us-east-1"
  const regions = [...new Set([globalRegion, ...(config.awsClient?.additionalRegions ?? [])])]
  if (config.awsClient?.profile) process.env.AWS_PROFILE = config.awsClient.profile

  const identity = await client(STSClient, globalRegion).send(new GetCallerIdentityCommand({}))
  const accountId = identity.Account
  if (!accountId) throw new Error("STS GetCallerIdentity did not return an account ID")
  log(`Account ${accountId}, regions ${regions.join(", ")}`)

  const base = { accountId, regions, globalRegion, warn, info: log }
  const candidates: Candidate[] = []
  const run = async (
    label: string,
    ctx: Context,
    collect: (c: Context) => Promise<Candidate[]>
  ) => {
    try {
      const found = await collect(ctx)
      log(`  ${label}: ${found.length} found`)
      candidates.push(...found)
    } catch (error) {
      warn(`${label}: ${(error as Error).name}: ${(error as Error).message}`)
    }
  }

  for (const region of regions) {
    log(`Region ${region}`)
    await Promise.all(
      Object.entries(REGIONAL_COLLECTORS).map(([name, collect]) =>
        run(`${name} (${region})`, { ...base, region }, collect)
      )
    )
  }
  log("Global services")
  await Promise.all(
    Object.entries(GLOBAL_COLLECTORS).map(([name, collect]) =>
      run(name, { ...base, region: globalRegion }, collect)
    )
  )

  const filters = config.filters ?? {}
  const alternatives = filters.anyOf ? ` and ${filters.anyOf.length} alternative(s)` : ""
  log(
    `Filtering ${candidates.length} resources on ${Object.keys(filters.tags ?? {}).length} tag filter(s)${alternatives}`
  )
  const kept = await selectResources(candidates, filters, warn)

  const accountArn = `arn:aws:iam::${accountId}:root`
  const alias = await accountAlias(globalRegion)
  const resources: Record<string, SnapshotResource> = {
    [accountArn]: {
      id: accountArn,
      arn: accountArn,
      type: "account",
      name: alias ?? options.accountName ?? accountId,
      attributes: { accountId },
    },
  }
  const usedRegions = new Set(
    kept.map((r) => r.attributes.region).filter((r): r is string => typeof r === "string")
  )
  for (const region of regions.filter((r) => usedRegions.has(r))) {
    const arn = `arn:aws:account::${accountId}:region/${region}`
    resources[arn] = {
      id: arn,
      arn,
      type: "aws:region",
      name: region,
      attributes: { regionId: region, accountId, region },
    }
  }
  kept
    .sort((a, b) => a.type.localeCompare(b.type) || a.arn.localeCompare(b.arn))
    .forEach((r) => (resources[r.arn] = r))

  log(`${Object.keys(resources).length} resources kept`)
  const unsupported = await listUnsupported(regions, filters, warn)
  log(`${unsupported.length} unsupported resources listed`)
  return {
    result: {
      generatedAt: new Date().toISOString(),
      rootId: accountArn,
      resources,
      unsupported,
    },
    warnings,
  }
}
