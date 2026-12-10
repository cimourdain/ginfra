import type { AWSInfraSnapshotResult } from "./cloud-providers/aws/index.js"
import type { CloudProviders } from "./cloud-providers/cloud-provider.types.js"
import type { InfraSnapshotItemDefaultAttributes } from "./cloud-providers/snapshot-result.types.js"

export type InfraSnapshot = InfraSnapshotItemDefaultAttributes & {
  version: 1
  name: string
  /** What the snapshot is, shown by the viewer under its name. */
  description?: string
  [CloudProviders.AWS]?: Record<string, AWSInfraSnapshotResult>
}
