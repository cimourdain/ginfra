import { Logger } from "../utils/logger.js"
import { AwsResourceType, type AwsResource } from "../snapshot/cloud-providers/aws/index.js"
import type { AWSGroupRelationship, AwsGraphData } from "./graph.js"
import { valuesAt } from "./attribute-links.js"

const fileLogger = new Logger("processing/derived-groups")

/** Resource types nested under another one, whose ARN starts theirs, and the type of that parent. */
const PREFIX_PARENT_TYPES: Partial<Record<AwsResource["type"], AwsResourceType>> = {
  [AwsResourceType.ApiGatewayResource]: AwsResourceType.ApiGatewayRestApi,
  [AwsResourceType.ApiGatewayDeployment]: AwsResourceType.ApiGatewayRestApi,
  [AwsResourceType.ApiGatewayStage]: AwsResourceType.ApiGatewayRestApi,
  [AwsResourceType.ApiGatewayAuthorizer]: AwsResourceType.ApiGatewayRestApi,
  [AwsResourceType.ApiGatewayMethod]: AwsResourceType.ApiGatewayResource,
  [AwsResourceType.ApiGatewayBasePathMapping]: AwsResourceType.ApiGatewayDomainName,
  [AwsResourceType.Route53RecordSet]: AwsResourceType.Route53HostedZone,
} as const

/** Account and region named by an ARN; a field is an empty string when the ARN does not name it. */
interface ArnOwner {
  readonly accountId: string
  readonly region: string
}

/** Gives the ARN of the parent of a resource, or `undefined` when the rule does not apply. */
type ParentRule = (resource: AwsResource) => string | undefined

/** Reads the region and account fields of an ARN (`arn:partition:service:region:account:…`). */
function arnOwner(arn: string): ArnOwner {
  const [, , , region = "", accountId = ""] = arn.split(":")
  return { accountId, region }
}

/**
 * Reads the account and region described by the ARN of a region resource. Both forms are handled:
 * `arn:aws:account::<account>:region/<region>` and the inspector's
 * `arn:aws:region::<account>:<region>`.
 *
 * @returns The owner, with empty fields when the ARN has neither form.
 */
function regionResourceOwner(arn: string): ArnOwner {
  const [, , service, , accountId = "", ...rest] = arn.split(":")
  const last = rest.join(":")
  if (service === "region") return { accountId, region: last }
  if (service === "account" && last.startsWith("region/"))
    return { accountId, region: last.slice("region/".length) }
  return { accountId: "", region: "" }
}

/**
 * Containment of the API Gateway resources read from their `path` attribute: `/orders/{id}` goes
 * under the resource of the same REST API whose path is `/orders`. Nothing is given for the root
 * path, nor when no resource has the parent path.
 *
 * @param resources - Every resource of the snapshot, among which the parents are looked up.
 */
function apiPathRule(resources: readonly AwsResource[]): ParentRule {
  /** Key of an API resource: the ARN part naming its REST API, and a path. */
  const key = (arn: string, path: string) =>
    `${arn.slice(0, arn.lastIndexOf("/resources/"))}|${path}`
  const pathOf = (r: AwsResource): string | undefined => {
    const { path } = r.attributes ?? {}
    return r.type === AwsResourceType.ApiGatewayResource && typeof path === "string"
      ? path
      : undefined
  }

  const byPath = new Map<string, string>()
  for (const r of resources) {
    const path = pathOf(r)
    if (path !== undefined) byPath.set(key(r.arn, path), r.arn)
  }
  fileLogger.debug(`Indexed ${byPath.size} API resource path(s)`)

  return (r) => {
    const path = pathOf(r)
    if (path === undefined || path === "/" || !path.startsWith("/")) return undefined
    return byPath.get(key(r.arn, path.slice(0, path.lastIndexOf("/")) || "/"))
  }
}

/**
 * Containment read from the ARN prefixes (`PREFIX_PARENT_TYPES`): the parent is the resource of
 * the expected type whose ARN is the longest prefix of the child ARN followed by `/`.
 *
 * @param resources - Every resource of the snapshot, among which the parents are looked up.
 */
function arnPrefixRule(resources: readonly AwsResource[]): ParentRule {
  const types = new Map(resources.map((r) => [r.arn, r.type]))
  fileLogger.debug(`Indexed the type of ${types.size} ARN(s)`)

  return (r) => {
    const parentType = PREFIX_PARENT_TYPES[r.type]
    if (parentType === undefined) return undefined
    // from the longest prefix to the shortest one
    for (let end = r.arn.lastIndexOf("/"); end > 0; end = r.arn.lastIndexOf("/", end - 1)) {
      const prefix = r.arn.slice(0, end)
      if (types.get(prefix) === parentType) return prefix
    }
    return undefined
  }
}

/**
 * Containment read from an attribute of the child naming an attribute of the parent: a subnet or
 * security group holds the `VpcId` of its VPC, an RDS instance the `DBClusterIdentifier` of its
 * cluster (the fields `Describe*` commands return). Without `childTypes` any type but the parent's
 * is concerned.
 */
interface AttributeParent {
  readonly parentType: AwsResourceType
  /** Attribute of the parent holding the identifier. */
  readonly parentAttribute: string
  /** Dot path to the identifier(s) in the child; lists met on the way are gone through. */
  readonly attribute: string
  readonly childTypes?: readonly AwsResourceType[]
  /**
   * The identifier names a resource of another type (by its attribute `attribute`), and the parent
   * is the one holding that resource's `read` attribute: an RDS cluster names its security groups,
   * which hold the `VpcId` of the VPC.
   */
  readonly via?: {
    readonly type: AwsResourceType
    readonly attribute: string
    readonly read: string
  }
}

const ATTRIBUTE_PARENTS: readonly AttributeParent[] = [
  {
    parentType: AwsResourceType.EC2Subnet,
    parentAttribute: "SubnetId",
    attribute: "SubnetId",
    childTypes: [AwsResourceType.EC2NetworkInterface],
  },
  { parentType: AwsResourceType.EC2VPC, parentAttribute: "VpcId", attribute: "VpcId" },
  {
    parentType: AwsResourceType.RDSDBCluster,
    parentAttribute: "DBClusterIdentifier",
    attribute: "DBClusterIdentifier",
    childTypes: [AwsResourceType.RDSDBInstance],
  },
  {
    parentType: AwsResourceType.EC2VPC,
    parentAttribute: "VpcId",
    attribute: "VpcSecurityGroups.VpcSecurityGroupId",
    childTypes: [AwsResourceType.RDSDBCluster],
    via: { type: AwsResourceType.EC2SecurityGroup, attribute: "GroupId", read: "VpcId" },
  },
  {
    parentType: AwsResourceType.SNSTopic,
    parentAttribute: "TopicArn",
    attribute: "TopicArn",
    childTypes: [AwsResourceType.SNSSubscription],
  },
]

/**
 * Containment from the attributes of {@link ATTRIBUTE_PARENTS}. An identifier is only unique within
 * an account and a region, which are part of the comparison.
 *
 * @param resources - Every resource of the snapshot, among which the parents are looked up.
 */
function attributeParentRule(resources: readonly AwsResource[]): ParentRule {
  const text = (r: AwsResource, key: string): string => {
    const v = r.attributes?.[key]
    return typeof v === "string" ? v : ""
  }
  const keyOf = (r: AwsResource, id: string) => `${text(r, "accountId")}|${text(r, "region")}|${id}`
  const indexOf = (type: AwsResourceType, attribute: string) => {
    const index = new Map<string, AwsResource>()
    for (const r of resources) {
      const id = text(r, attribute)
      if (r.type === type && id) index.set(keyOf(r, id), r)
    }
    return index
  }

  const parents = ATTRIBUTE_PARENTS.map((rule) => {
    const index = indexOf(rule.parentType, rule.parentAttribute)
    const viaIndex = rule.via ? indexOf(rule.via.type, rule.via.attribute) : undefined
    fileLogger.debug(`Indexed ${index.size} ${rule.parentType} by ${rule.parentAttribute}`)
    return { rule, index, viaIndex }
  })

  return (r) => {
    for (const { rule, index, viaIndex } of parents) {
      if (r.type === rule.parentType) continue
      if (rule.childTypes && !rule.childTypes.includes(r.type as AwsResourceType)) continue
      for (const id of valuesAt(r.attributes, rule.attribute.split("."))) {
        if (typeof id !== "string" || !id) continue
        const holder = rule.via ? viaIndex?.get(keyOf(r, id)) : r
        const value = holder && (rule.via ? text(holder, rule.via.read) : id)
        const parent = holder && value ? index.get(keyOf(holder, value)) : undefined
        if (parent) return parent.arn
      }
    }
    return undefined
  }
}

/**
 * Owner of a resource: the account and region its ARN names, completed by its `accountId` and
 * `region` attributes where the ARN is silent (S3 buckets, hosted zones).
 */
function resourceOwner(r: AwsResource): ArnOwner & { readonly declared: boolean } {
  const fromArn = arnOwner(r.arn)
  const text = (key: string) => {
    const v = r.attributes?.[key]
    return typeof v === "string" ? v : ""
  }
  return {
    accountId: fromArn.accountId || text("accountId"),
    region: fromArn.region || text("region"),
    declared: text("accountId") !== "",
  }
}

/**
 * Containment read from the account and region of the resources: a region goes under its account,
 * and any other resource whose owner names both goes under that region. A resource whose
 * `accountId` attribute is set but which has no region (S3 buckets, hosted zones) goes directly
 * under its account. No parent is given when the account or region resource is not in the snapshot.
 *
 * @param resources - Every resource of the snapshot, among which the parents are looked up.
 */
function ownerRule(resources: readonly AwsResource[]): ParentRule {
  const accounts = new Map<string, string>()
  const regions = new Map<string, string>()
  const key = ({ accountId, region }: ArnOwner) => `${accountId}|${region}`
  for (const r of resources) {
    if (r.type === "account") {
      const { accountId } = arnOwner(r.arn)
      // first one wins: it is the one of the first entry, whose root is the default entrypoint
      if (accountId && !accounts.has(accountId)) accounts.set(accountId, r.arn)
    } else if (r.type === "aws:region") {
      const owner = regionResourceOwner(r.arn)
      if (owner.accountId && owner.region) regions.set(key(owner), r.arn)
    }
  }
  fileLogger.debug(`Indexed ${accounts.size} account(s) and ${regions.size} region(s)`)

  return (r) => {
    if (r.type === "account") return undefined
    if (r.type === "aws:region") return accounts.get(regionResourceOwner(r.arn).accountId)
    const owner = resourceOwner(r)
    if (owner.accountId && owner.region) return regions.get(key(owner))
    // no region: only a resource saying which account it belongs to is placed in it
    return owner.declared && owner.accountId ? accounts.get(owner.accountId) : undefined
  }
}

/**
 * Adds the group edges which can be derived from the resources. A resource which already has a
 * parent is left as it is; otherwise the first rule giving a parent wins.
 *
 * @returns A copy of the graph with the derived edges after the existing ones.
 */
export function withDerivedGroups(graph: AwsGraphData): AwsGraphData {
  fileLogger.debug(`Deriving the groups of ${graph.resources.length} resource(s)`)
  // ordered by precedence: a more specific containment goes before the account / region one
  const rules: readonly ParentRule[] = [
    apiPathRule(graph.resources),
    arnPrefixRule(graph.resources),
    attributeParentRule(graph.resources),
    ownerRule(graph.resources),
  ]

  const parented = new Set(graph.groups.map((g) => g.child))
  const derived: AWSGroupRelationship[] = []
  for (const r of graph.resources) {
    if (parented.has(r.arn)) continue
    for (const rule of rules) {
      const parent = rule(r)
      if (parent === undefined) continue
      derived.push({ parent, child: r.arn })
      parented.add(r.arn)
      break
    }
  }
  fileLogger.debug(`Derived ${derived.length} group edge(s)`)
  return { ...graph, groups: [...graph.groups, ...derived] }
}
