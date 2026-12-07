# Diagram configuration

The configuration is a YAML text, typed in the **Diagram definition** panel. All keys are optional.

## Example

This is the configuration of the screenshots:

```yaml
diagram:
  theme: light
  filters:
    - attribute: type
      regex: "^(?!AWS::IAM::)"
  styles:
    resources:
      default:
        spacing: 48
      custom:
        - name: Orders team
          filter:
            attribute: metadata.tag.team
            regex: "^orders$"
          style:
            border-color: "#b7791f"
            background-color: "#fefcbf"
        - name: Dead-letter queues
          filter:
            attribute: name
            regex: "-dlq$"
          style:
            border-color: "#c53030"
            background-color: "#fed7d7"

layout:
  rows:
    - columns: [route53, cloudfront, s3]
    - columns: [apigateway, lambda]
    - columns: [sns, sqs, secretsmanager]

subgroup-layouts:
  apigateway:
    rows:
      - columns: [AWS::ApiGateway::RestApi]

subgroup-dispositions:
  apigateway/*:
    Method:
      direction: Horizontal
      split-after-count: 2
```

## Choose what is drawn

```yaml
diagram:
  entrypoint: arn:aws:lambda:eu-west-1:123456789012:function:CreateOrder
  inspection-depth: 1 # links followed from the entrypoint
  filters: # a resource must match all of them
    - attribute: metadata.tag.environment
      regex: "^(?!prod$)" # anything but prod; resources without the tag never match
```

Resources contained in another one are linked to it, and links are followed both ways.

## Styles and legend

`diagram.styles.resources.custom` colours the resources matching a filter. Each style is an item of the legend at the
bottom of the page, under its `name`, or else the attribute and the regex.

`diagram.styles.resources.default.spacing` sets the pixels between resources (24 at least, 56 by default), as a number
or as `{ horizontal: 32, vertical: 24 }`.

## Groups and layout

```yaml
groups: # resources taken out of their service group
  database:
    name: Database
    filters:
      - attribute: arn
        regex: "^arn:aws:rds:"
    layout-disposition:
      direction: Vertical # Horizontal | Vertical
      split-after-count: 3

layout: # rows and columns of groups
  rows:
    - columns: [apigateway, lambda, database]

subgroup-layouts: # rows and columns of the subgroups of a service
  apigateway:
    rows:
      - columns: [AWS::ApiGateway::RestApi] # every REST API not named, side by side

subgroup-dispositions: # arrangement of the resources inside subgroups
  apigateway/*:
    Method:
      direction: Horizontal
      split-after-count: 3
```

## Change the defaults

Rendering defaults and service match rules, links included (`DiagramSpec`), are in `config/viewer.defaults.json`. The
`config/viewer.*` files (`.json`, `.yaml` or `.yml`) are deep-merged in alphabetical order, then the files of the
`VIEWER_SPECS_OVERRIDES` environment variable (paths or URLs, comma separated): later keys win and arrays are replaced.

Each file is validated against `config/json-schemas/viewer-config.schema.json`, generated from
`packages/viewer/src/spec.types.ts` by `make schema`.
