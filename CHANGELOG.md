# Changelog

## 1.0.0 (2026-12-08)


### ⚠ BREAKING CHANGES

* the configuration key cloudProvidersProfiles is now cloudProvidersInspections, the option -p, --cloud-provider-profile is now -i, --cloud-provider-inspection, and `make inspect` takes INSPECTION= instead of PROFILE=.
* config/ is now models/, with the built-in files in models/defaults/ named after their schema (inspector-config.defaults*, viewer-config.defaults*). The user's viewer override files must be named viewer-config.* instead of viewer.*.
* DIAGRAM_FILES_ALLOWED_SOURCES is now SNAPSHOTS_LOCATIONS and VIEWER_PRESETS_LOCATION is now VIEWER_DIAGRAM_VIEWS_CONFIG_LOCATIONS. The default folders are data/snapshots, data/viewer/diagram-view-configs and data/viewer/config. The settings.json key defaultPreset is now defaultDiagramViewConfig, and the /presets and /diagram-files/sources endpoints are replaced by /diagram-view-configs and /locations.json.
* the `hierarchy` and `links` of a snapshot are ignored.
* **inspector:** `filters.tags` is a map, with `null` for any value, instead of a list of `{key, value}`. Unknown inspector filter keys now stop the scan. `--tag` replaces all the filters of a profile.
* **viewer:** `subgroup-layouts` and `subgroup-dispositions` are removed. Place generated groups with `layout`, by key (e.g. `apigateway/api/*`). Group keys can no longer hold "/" or "*".

### :rocket: Features

* add JSON schemas and move config/ to models/ ([03d0bcb](https://github.com/cimourdain/ginfra/commit/03d0bcb43de960b1e8dead4454ea3e933fc46fc8))
* draw AWS infrastructure with ginfra ([2986b44](https://github.com/cimourdain/ginfra/commit/2986b441fbe194f49b174f0beb3cd80172770821))
* **inspector:** process a snapshot for the viewer ([e4afd3a](https://github.com/cimourdain/ginfra/commit/e4afd3a9341ddc1af04b0725f215a325e32d30b5))
* **inspector:** support anyOf filters and write tags as maps ([1e8f50e](https://github.com/cimourdain/ginfra/commit/1e8f50e56dddf29f0c9a2b097a4a6c7a7e147d91))
* reduce snapshots to resources ([9b110de](https://github.com/cimourdain/ginfra/commit/9b110de166461328eaca9f368f15037df27c414d))
* rename presets to Diagram View Configurations and move data ([ad36c7e](https://github.com/cimourdain/ginfra/commit/ad36c7ecb085321bcc4ca2c1a2cdcac785ab2123))
* **viewer:** add default diagram settings and rework the panel ([771bb31](https://github.com/cimourdain/ginfra/commit/771bb3138f3b14c6ae1f2add79a3dc8afe7128c2))
* **viewer:** replace subgroups with nested groups ([0ac2754](https://github.com/cimourdain/ginfra/commit/0ac275473f6cfcdf23cfa6354b9d7927f44c7797))
* **viewer:** save processed snapshots and diagrams ([4c36d5c](https://github.com/cimourdain/ginfra/commit/4c36d5c7d01c602ced92479aa13d4f92a71bb798))
* **viewer:** save settings and handle read-only locations ([e476717](https://github.com/cimourdain/ginfra/commit/e476717227fc780d81c39f76b24fc81360e5181c))


### :bug: Bug Fixes

* **viewer:** validate the merged configuration, not each file ([3a98402](https://github.com/cimourdain/ginfra/commit/3a984027722b9fb2a22e4b1c4d2ddb6cb806b7f3))


### :recycle: Refactoring

* move the snapshot processing to core ([66f4438](https://github.com/cimourdain/ginfra/commit/66f443838764f983ed533103e611b7b02f81f694))
* rename profiles to inspections ([3c5fd55](https://github.com/cimourdain/ginfra/commit/3c5fd553a8191546b8faed54013a77729b2f8981))
