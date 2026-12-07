import {
  CloudFrontClient,
  GetDistributionCommand,
  ListDistributionsCommand,
  ListTagsForResourceCommand as CloudFrontListTags,
} from "@aws-sdk/client-cloudfront"
import {
  ListHostedZonesCommand,
  ListResourceRecordSetsCommand,
  ListTagsForResourceCommand as Route53ListTags,
  Route53Client,
  type ResourceRecordSet,
  type RRType,
} from "@aws-sdk/client-route-53"
import {
  GetBucketTaggingCommand,
  GetPublicAccessBlockCommand,
  ListBucketsCommand,
  S3Client,
} from "@aws-sdk/client-s3"
import { client } from "../clients.js"
import type { Candidate, Context } from "../types.js"
import { candidate, isError, mapLimit, paginate, plain, tagsOf } from "../util.js"

/**
 * S3 buckets (global listing, no region in the snapshot). Tags come from `GetBucketTagging`, which
 * answers `NoSuchTagSet` for an untagged bucket; the public access block from
 * `GetPublicAccessBlock` for the kept ones.
 */
export async function collectS3(ctx: Context): Promise<Candidate[]> {
  const s3 = client(S3Client, ctx.globalRegion, { followRegionRedirects: true })
  const { Buckets = [] } = await s3.send(new ListBucketsCommand({}))
  return mapLimit(Buckets, 8, async (b) => {
    let tags = {}
    try {
      tags = tagsOf((await s3.send(new GetBucketTaggingCommand({ Bucket: b.Name }))).TagSet)
    } catch (error) {
      if (!isError(error, "NoSuchTagSet"))
        ctx.warn(`S3 ${b.Name}: tags unavailable (${(error as Error).name})`)
    }
    const c = candidate(ctx, {
      arn: `arn:aws:s3:::${b.Name}`,
      type: "AWS::S3::Bucket",
      name: b.Name!,
      attributes: { creationDate: b.CreationDate?.toISOString(), BucketRegion: b.BucketRegion },
      tags,
      region: null,
    })
    c.expand = async () => {
      try {
        const { PublicAccessBlockConfiguration: p } = await s3.send(
          new GetPublicAccessBlockCommand({ Bucket: b.Name })
        )
        c.resource.attributes.publicAccessBlock = !!(
          p?.BlockPublicAcls &&
          p.IgnorePublicAcls &&
          p.BlockPublicPolicy &&
          p.RestrictPublicBuckets
        )
      } catch (error) {
        if (!isError(error, "NoSuchPublicAccessBlockConfiguration")) throw error
        c.resource.attributes.publicAccessBlock = false
      }
      return []
    }
    return c
  })
}

/**
 * Route 53 hosted zones and their records. NS and SOA records are left out: every zone has them
 * and nothing reads them. A record that has a `SetIdentifier` (weighted, latency...) gets it in its ARN.
 */
export async function collectRoute53(ctx: Context): Promise<Candidate[]> {
  const r53 = client(Route53Client, ctx.globalRegion)
  const zones = await paginate(async (Marker) => {
    const r = await r53.send(new ListHostedZonesCommand({ Marker }))
    return { items: r.HostedZones, next: r.IsTruncated ? r.NextMarker : undefined }
  })
  return mapLimit(zones, 6, async (z) => {
    const id = z.Id!.replace("/hostedzone/", "")
    const arn = `arn:aws:route53:::hostedzone/${id}`
    const { ResourceTagSet } = await r53.send(
      new Route53ListTags({ ResourceType: "hostedzone", ResourceId: id })
    )
    const c = candidate(ctx, {
      arn,
      type: "AWS::Route53::HostedZone",
      name: z.Name!.replace(/\.$/, ""),
      attributes: {
        name: z.Name,
        privateZone: z.Config?.PrivateZone ?? false,
        recordSetCount: z.ResourceRecordSetCount,
        comment: z.Config?.Comment || undefined,
      },
      tags: tagsOf(ResourceTagSet?.Tags),
      region: null,
    })
    c.expand = async () => {
      const records: ResourceRecordSet[] = []
      let start: { name?: string; type?: string; identifier?: string } = {}
      for (;;) {
        const r = await r53.send(
          new ListResourceRecordSetsCommand({
            HostedZoneId: id,
            StartRecordName: start.name,
            StartRecordType: start.type as RRType | undefined,
            StartRecordIdentifier: start.identifier,
          })
        )
        records.push(...(r.ResourceRecordSets ?? []))
        if (!r.IsTruncated) break
        start = {
          name: r.NextRecordName,
          type: r.NextRecordType,
          identifier: r.NextRecordIdentifier,
        }
      }
      const seen = new Set<string>()
      const out: Candidate[] = []
      for (const rec of records) {
        if (rec.Type === "NS" || rec.Type === "SOA") continue
        const { Name, Type, ...rest } = plain<Record<string, unknown>>(rec)
        const recordArn = `${arn}/recordset/${rec.Name}/${rec.Type}${rec.SetIdentifier ? `/${rec.SetIdentifier}` : ""}`
        if (seen.has(recordArn)) continue
        seen.add(recordArn)
        out.push(
          candidate(ctx, {
            arn: recordArn,
            type: "AWS::Route53::RecordSet",
            name: rec.Name!.replace(/\.$/, ""),
            attributes: { name: Name, type: Type, ...rest },
            inheritFrom: arn,
            region: null,
          })
        )
      }
      return out
    }
    return c
  })
}

/**
 * CloudFront distributions (global). The list gives the tags (`ListTagsForResource`); the kept
 * ones are read with `GetDistribution`, whose output (`Distribution`) becomes the attributes.
 */
export async function collectCloudFront(ctx: Context): Promise<Candidate[]> {
  const cf = client(CloudFrontClient, "us-east-1")
  const items = await paginate(async (Marker) => {
    const r = await cf.send(new ListDistributionsCommand({ Marker }))
    return { items: r.DistributionList?.Items, next: r.DistributionList?.NextMarker }
  })
  return mapLimit(items, 8, async (d) => {
    const { Tags } = await cf.send(new CloudFrontListTags({ Resource: d.ARN }))
    const c = candidate(ctx, {
      arn: d.ARN!,
      type: "AWS::CloudFront::Distribution",
      name: d.Comment || d.Aliases?.Items?.[0] || d.Id!,
      attributes: { Id: d.Id, ARN: d.ARN, DomainName: d.DomainName, Status: d.Status },
      tags: tagsOf(Tags?.Items),
      region: null,
    })
    c.expand = async () => {
      const { Distribution } = await cf.send(new GetDistributionCommand({ Id: d.Id }))
      c.resource.attributes = { ...plain(Distribution), accountId: ctx.accountId }
      return []
    }
    return c
  })
}
