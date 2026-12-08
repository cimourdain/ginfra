---
layout: home

hero:
  name: ginfra
  text: Your AWS infrastructure, drawn
  tagline: Scan an account into a snapshot file, then explore it as an interactive architecture diagram.
  actions:
    - theme: brand
      text: Getting started
      link: /inspector/
---

![The ginfra viewer showing the diagram of an example account](./viewer/images/overview.png)

- 🔍 **Read-only scan**: collect the resources of an account, filtered on their tags.
- 🗺️ **Diagram without drawing**: resources are grouped by account, region and service.
- 🔗 **Links found for you**: read from attributes, policies and containment.
- 🎯 **Focus**: start from any resource and choose how far to follow its links.
- 🎨 **Make it yours**: filters, groups, layout and styles in a YAML configuration, with a legend.
- 💾 **Reuse and share**: save Diagram View Configurations, copy a link to a view, download it as an image.
- 📦 **Easy to run**: a single inspector executable, and a viewer which deploys as an AWS Lambda.
