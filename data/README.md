# data

Files read and written by the inspector and the viewer. Each folder says which JSON schema its files follow, and which defaults they complete.

| Folder                                                                   | Holds                                   |
| ------------------------------------------------------------------------ | --------------------------------------- |
| [inspector/config](inspector/config/README.md)                           | Your inspector configuration files      |
| [snapshots](snapshots/README.md)                                         | Snapshots written by the inspector      |
| [viewer/app-settings](viewer/app-settings/README.md)                     | Your settings of the viewer application |
| [viewer/diagram-engine-spec](viewer/diagram-engine-spec/README.md)       | Your rules for the rendering engine     |
| [viewer/diagram-configurations](viewer/diagram-configurations/README.md) | Saved Diagram Configurations            |
| [viewer/processed](viewer/processed/README.md)                           | Results the viewer saves to draw faster |

The schemas are in [models/](../models/) and the defaults in [models/defaults/](../models/defaults/).
