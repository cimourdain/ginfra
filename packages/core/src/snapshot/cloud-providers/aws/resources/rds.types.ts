import type { AwsResource } from "../resource.types.js"

/** Fields of a `DBCluster` of `DescribeDBClusters`. */
export type RDSDBClusterAttributes = {
  DBClusterIdentifier?: string
  DBClusterArn?: string
  Engine?: string
  EngineVersion?: string
  Status?: string
  MultiAZ?: boolean
  IAMDatabaseAuthenticationEnabled?: boolean
  /** Name of the DB subnet group (not its subnets: those are on the instances). */
  DBSubnetGroup?: string
  VpcSecurityGroups?: { VpcSecurityGroupId?: string; Status?: string }[]
  DBClusterMembers?: {
    DBInstanceIdentifier?: string
    IsClusterWriter?: boolean
    PromotionTier?: number
  }[]
  MasterUserSecret?: { SecretArn?: string; SecretStatus?: string }
}

export type RDSDBCluster<A extends RDSDBClusterAttributes = RDSDBClusterAttributes> = AwsResource<A>

/** Fields of a `DBInstance` of `DescribeDBInstances`. */
export type RDSDBInstanceAttributes = {
  DBInstanceIdentifier?: string
  DBInstanceArn?: string
  DBInstanceClass?: string
  DBInstanceStatus?: string
  Engine?: string
  EngineVersion?: string
  /** Identifier (not the ARN) of the cluster the instance belongs to. */
  DBClusterIdentifier?: string
  Endpoint?: { Address?: string; Port?: number; HostedZoneId?: string }
  VpcSecurityGroups?: { VpcSecurityGroupId?: string; Status?: string }[]
  DBSubnetGroup?: {
    DBSubnetGroupName?: string
    VpcId?: string
    Subnets?: { SubnetIdentifier?: string; SubnetStatus?: string }[]
  }
  AvailabilityZone?: string
  MultiAZ?: boolean
  PubliclyAccessible?: boolean
  StorageEncrypted?: boolean
  PromotionTier?: number
}

export type RDSDBInstance<A extends RDSDBInstanceAttributes = RDSDBInstanceAttributes> =
  AwsResource<A>

/** Fields of a `DBSubnetGroup` of `DescribeDBSubnetGroups`. */
export type RDSDBSubnetGroupAttributes = {
  DBSubnetGroupName?: string
  DBSubnetGroupDescription?: string
  DBSubnetGroupArn?: string
  VpcId?: string
  SubnetGroupStatus?: string
  Subnets?: {
    SubnetIdentifier?: string
    SubnetAvailabilityZone?: { Name?: string }
    SubnetStatus?: string
  }[]
  SupportedNetworkTypes?: string[]
}

export type RDSDBSubnetGroup<A extends RDSDBSubnetGroupAttributes = RDSDBSubnetGroupAttributes> =
  AwsResource<A>
