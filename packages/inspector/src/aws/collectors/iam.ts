import {
  GetPolicyVersionCommand,
  IAMClient,
  ListAccountAliasesCommand,
  ListAttachedRolePoliciesCommand,
  ListEntitiesForPolicyCommand,
  ListPoliciesCommand,
  ListPolicyTagsCommand,
  ListRolesCommand,
  ListRoleTagsCommand,
} from "@aws-sdk/client-iam"
import { client } from "../clients.js"
import type { Candidate, Context } from "../types.js"
import {
  candidate,
  decodePolicyDocument,
  mapLimit,
  paginate,
  plain,
  tagsOf,
  without,
} from "../util.js"

/** The account alias, which names the account in the diagram (none: the account id is used). */
export async function accountAlias(globalRegion: string): Promise<string | undefined> {
  try {
    const iam = client(IAMClient, globalRegion)
    return (await iam.send(new ListAccountAliasesCommand({}))).AccountAliases?.[0]
  } catch {
    return undefined
  }
}

/**
 * IAM roles. `ListRoles` gives the role, `ListRoleTags` its tags (one call per role). The policies
 * attached (`ListAttachedRolePolicies`) are read for the kept roles, and the trust policy, which IAM
 * returns URL-encoded, is decoded.
 */
export async function collectIamRoles(ctx: Context): Promise<Candidate[]> {
  const iam = client(IAMClient, ctx.globalRegion)
  const roles = await paginate(async (Marker) => {
    const r = await iam.send(new ListRolesCommand({ Marker }))
    return { items: r.Roles, next: r.IsTruncated ? r.Marker : undefined }
  })
  return mapLimit(roles, 10, async (role) => {
    const { Tags } = await iam.send(new ListRoleTagsCommand({ RoleName: role.RoleName }))
    const c = candidate(ctx, {
      arn: role.Arn!,
      type: "AWS::IAM::Role",
      name: role.RoleName!,
      attributes: {
        ...without(role, "AssumeRolePolicyDocument", "RoleLastUsed"),
        AssumeRolePolicyDocument: decodePolicyDocument(role.AssumeRolePolicyDocument),
      },
      tags: tagsOf(Tags),
      region: null,
    })
    c.expand = async () => {
      const attached = await paginate(async (Marker) => {
        const r = await iam.send(
          new ListAttachedRolePoliciesCommand({ RoleName: role.RoleName, Marker })
        )
        return { items: r.AttachedPolicies, next: r.IsTruncated ? r.Marker : undefined }
      })
      c.resource.attributes.AttachedPolicies = plain(attached)
      return []
    }
    return c
  })
}

/**
 * Customer managed policies (`ListPolicies`, scope `Local`; the AWS managed ones are not part of
 * the account). Tags come from `ListPolicyTags`. For the kept policies, `ListEntitiesForPolicy` gives
 * the roles, groups and users it is attached to, and `GetPolicyVersion` its document.
 */
export async function collectIamPolicies(ctx: Context): Promise<Candidate[]> {
  const iam = client(IAMClient, ctx.globalRegion)
  const policies = await paginate(async (Marker) => {
    const r = await iam.send(new ListPoliciesCommand({ Scope: "Local", Marker }))
    return { items: r.Policies, next: r.IsTruncated ? r.Marker : undefined }
  })
  return mapLimit(policies, 10, async (p) => {
    const { Tags } = await iam.send(new ListPolicyTagsCommand({ PolicyArn: p.Arn }))
    const c = candidate(ctx, {
      arn: p.Arn!,
      type: "AWS::IAM::ManagedPolicy",
      name: p.PolicyName!,
      attributes: without(p, "Tags"),
      tags: tagsOf(Tags),
      region: null,
    })
    c.expand = async () => {
      const entities = await iam.send(new ListEntitiesForPolicyCommand({ PolicyArn: p.Arn }))
      const { PolicyVersion } = await iam.send(
        new GetPolicyVersionCommand({ PolicyArn: p.Arn, VersionId: p.DefaultVersionId })
      )
      Object.assign(c.resource.attributes, {
        PolicyRoles: plain(entities.PolicyRoles ?? []),
        PolicyGroups: plain(entities.PolicyGroups ?? []),
        PolicyUsers: plain(entities.PolicyUsers ?? []),
        Document: decodePolicyDocument(PolicyVersion?.Document),
      })
      return []
    }
    return c
  })
}
