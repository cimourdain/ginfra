# Viewer

The viewer draws a [snapshot](../snapshots/): resources grouped by account, region and service, and the links between them, read from
their attributes. The screenshots below show the example snapshot of the repository, a fictional account.

![The diagram of the example snapshot, with its legend](./images/overview.png)

## Run it

[Deploy it as an AWS Lambda](./aws/lambda.md) with the zip of a release, or run it on your computer
[from the sources](../contributing/index.md#from-the-sources).

## Open a snapshot

The button at the top right opens and closes the **Diagram Configuration** panel. In its **Snapshot** section, pick a
file in the list, or upload one from your computer (folder button). The list holds the `.json` files of the
folders and S3 prefixes set as [snapshot locations](./viewer-configuration.md#snapshots). The link and arrow buttons
next to it share and download the view (see below). Under them, the snapshot shows its name and its `description`, if
it has one, and a **details** button (flask icon) opens its configuration: the name, the description, the date, the
inspections and, in **Full configuration**, the complete snapshot JSON.

## Shape the diagram

The **Diagram Configuration** panel takes a [YAML configuration](./configuration): filters, entrypoint, styles, layout.
**Apply** draws it. Below, **Save** keeps it as a Diagram Configuration and **Load** brings one back. The **Help**
tabs of the panel list the group keys and the format. With the cursor in the
configuration, click a group key to insert it there.

![The diagram definition panel with an applied configuration](./images/configuration.png)

## Follow the links

Click a resource to see what it is linked to. **Set as entrypoint** draws the diagram from that resource only: what
leads to it and what it reaches. **Apply** the configuration to draw everything again.

![The links of a Lambda function](./images/resource-links.png)

## Resource definition panel

Select **Show the resource definition on click** in the "Interactivity" section of the "Diagram Configuration" panel
(disabled by default). Clicking a resource then opens a panel below the diagram with these tabs:

- **Resource**: its definition as stored in the snapshot (JSON);
- **Link to this resource**: the links pointing to it;
- **Link from this resource**: the links starting from it;
- **Unresolved links**, when there are some: its permissions for which nothing is found in the snapshot, and why.

Each link gives the attribute and value it was read from, and the resources it was built from: the other end and, when
there are some, those followed to find it (a function's role and policy, for instance). Open one to see its definition.
Links read from nowhere come from the grouping of the resources. A resource into which others are collapsed also lists
their links, and a link is listed even when its other end is not drawn. A link of a
[wildcard permission](./aws/groups-and-links.md#wildcard-permissions) goes to a group: it is listed on the resource
having the permission, with the resources it covers.

Click the resource again, or the panel's close button, to close it. The setting is saved in Diagram Configurations
and share links, and the panel is not part of the downloaded image.

## Share and export

- The link button copies a link holding the snapshot name and the configuration (not the snapshot itself).
- The arrow button (down) downloads the diagram as a PNG, with the legend of the custom styles.

## Settings

The themes, the default diagram, the default Diagram Configuration and those of given snapshots, the default interactivity options and the locations in use are in **Settings**. A deployment can set
[those locations and the default settings](./viewer-configuration.md).

![The settings page](./images/settings.png)
