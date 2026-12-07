import { ListSecretsCommand, SecretsManagerClient } from "@aws-sdk/client-secrets-manager"
import { client } from "../clients.js"
import type { Candidate, Context } from "../types.js"
import { candidate, paginate, tagsOf } from "../util.js"

/** Secrets (metadata only: the values are never read). `ListSecrets` includes the tags. */
export async function collectSecrets(ctx: Context): Promise<Candidate[]> {
  const sm = client(SecretsManagerClient, ctx.region)
  const secrets = await paginate(async (NextToken) => {
    const r = await sm.send(new ListSecretsCommand({ NextToken }))
    return { items: r.SecretList, next: r.NextToken }
  })
  return secrets.map((s) =>
    candidate(ctx, {
      arn: s.ARN!,
      type: "AWS::SecretsManager::Secret",
      name: s.Name!,
      attributes: {
        description: s.Description,
        rotationEnabled: s.RotationEnabled ?? false,
        kmsKeyId: s.KmsKeyId,
        createdDate: s.CreatedDate?.toISOString(),
        lastChangedDate: s.LastChangedDate?.toISOString(),
      },
      tags: tagsOf(s.Tags),
    })
  )
}
