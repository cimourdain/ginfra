import type { AwsResource } from "../resource.types.js"

/** A statement of an IAM policy document. */
export type IAMPolicyStatement = {
  Sid?: string
  Effect?: "Allow" | "Deny"
  Principal?: unknown
  Action?: string | string[]
  NotAction?: string | string[]
  Resource?: string | string[]
  NotResource?: string | string[]
  Condition?: Record<string, unknown>
}

export type IAMPolicyDocument = {
  Version?: string
  Statement?: IAMPolicyStatement[]
}

/**
 * Fields of a `Role` of `GetRole`, completed with the `AttachedPolicies` of `ListAttachedRolePolicies`.
 * A role has several policies.
 */
export type IAMRoleAttributes = {
  Path?: string
  RoleName?: string
  RoleId?: string
  Arn?: string
  CreateDate?: string
  AssumeRolePolicyDocument?: IAMPolicyDocument
  MaxSessionDuration?: number
  AttachedPolicies?: { PolicyName?: string; PolicyArn?: string }[]
}

export type IAMRole<A extends IAMRoleAttributes = IAMRoleAttributes> = AwsResource<A>

/**
 * Fields of a `Policy` of `GetPolicy`, completed with `PolicyRoles` (and groups, users) of
 * `ListEntitiesForPolicy` and the `Document` of `GetPolicyVersion`. A policy is attached to several roles.
 */
export type IAMManagedPolicyAttributes = {
  PolicyName?: string
  PolicyId?: string
  Arn?: string
  Path?: string
  DefaultVersionId?: string
  AttachmentCount?: number
  PermissionsBoundaryUsageCount?: number
  IsAttachable?: boolean
  CreateDate?: string
  UpdateDate?: string
  PolicyRoles?: { RoleName?: string; RoleId?: string }[]
  PolicyGroups?: { GroupName?: string; GroupId?: string }[]
  PolicyUsers?: { UserName?: string; UserId?: string }[]
  Document?: IAMPolicyDocument
}

export type IAMManagedPolicy<A extends IAMManagedPolicyAttributes = IAMManagedPolicyAttributes> =
  AwsResource<A>
