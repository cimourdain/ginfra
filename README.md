# ginfra

ginfra draws your AWS infrastructure: its inspector scans an account into a snapshot file, and its viewer turns that file into an interactive architecture diagram.
[Read the documentation](https://cimourdain.github.io/ginfra/).

![The ginfra viewer showing the diagram of an example account](docs/en/viewer/images/overview.png)

- 🔍 **Read-only scan**: collect the resources of an account, filtered on their tags.
- 🗺️ **Diagram without drawing**: resources are grouped by account, region and service.
- 🔗 **Links found for you**: read from attributes, policies and containment.
- 🎯 **Focus**: start from any resource and choose how far to follow its links.
- 🎨 **Make it yours**: filters, groups, layout and styles in a YAML configuration, with a legend.
- 💾 **Reuse and share**: save Diagram View Configurations, copy a link to a view, download it as an image.
- 📦 **Easy to run**: a single inspector executable, and a viewer which deploys as an AWS Lambda.

## TLDR

Needs Node.js ≥ 26 and the AWS CLI.

```bash
# 1. Clone the repository and install the dependencies
git clone https://github.com/cimourdain/ginfra.git
cd ginfra
make install

# 2. Log in to AWS (SSO profile)
aws sso login --profile my-profile

# 3. Run the inspector with the AWS profile (writes a snapshot into data/snapshots/)
AWS_PROFILE=my-profile make inspect

# 4. Run the viewer
make view          # http://localhost:5173
```

## Supported Cloud Providers

Only **AWS** is supported for now. These resource types are collected:

| Service                | Resource types (`AWS::…`)                                                                                                                                                                                                                            |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| API Gateway (REST)     | `ApiGateway::RestApi`, `ApiGateway::Resource`, `ApiGateway::Method`, `ApiGateway::Authorizer`, `ApiGateway::Deployment`, `ApiGateway::Stage`, `ApiGateway::DomainName`, `ApiGateway::BasePathMapping`, `ApiGateway::UsagePlan`, `ApiGateway::ApiKey` |
| CloudFront             | `CloudFront::Distribution`                                                                                                                                                                                                                           |
| EC2 networking         | `EC2::VPC`, `EC2::Subnet`, `EC2::SecurityGroup`, `EC2::VPCEndpoint`, `EC2::NetworkInterface`                                                                                                                                                         |
| Elastic Load Balancing | `ElasticLoadBalancingV2::LoadBalancer`, `ElasticLoadBalancingV2::TargetGroup`                                                                                                                                                                        |
| IAM                    | `IAM::Role`, `IAM::ManagedPolicy` (customer managed)                                                                                                                                                                                                 |
| Lambda                 | `Lambda::Function`                                                                                                                                                                                                                                   |
| RDS                    | `RDS::DBCluster`, `RDS::DBInstance`, `RDS::DBSubnetGroup`                                                                                                                                                                                            |
| Route 53               | `Route53::HostedZone`, `Route53::RecordSet`                                                                                                                                                                                                          |
| S3                     | `S3::Bucket`                                                                                                                                                                                                                                         |
| Secrets Manager        | `SecretsManager::Secret` (never its value)                                                                                                                                                                                                           |
| SNS                    | `SNS::Topic`, `SNS::Subscription`                                                                                                                                                                                                                    |
| SQS                    | `SQS::Queue`                                                                                                                                                                                                                                         |

See [what is collected](https://cimourdain.github.io/ginfra/inspector/aws/post-processing) for the details of each one.
