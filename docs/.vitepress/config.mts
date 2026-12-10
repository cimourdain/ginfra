/**
 * VitePress configuration of the documentation site, generated from the Markdown files of
 * `docs/en/`. Published on GitHub Pages under `/<repository>/`: the workflow
 * (`.github/workflows/docs.yml`) sets `DOCS_BASE` to that; locally the site is served from `/`.
 */
import { readFileSync } from "node:fs"
import { defineConfig, type DefaultTheme } from "vitepress"

const icon = readFileSync(
  new URL("../../packages/viewer/public/app-icon.svg", import.meta.url),
  "utf8"
)

/** Heading anchors as GitHub builds them, so that links work on both. */
const githubAnchor = (heading: string) =>
  heading
    .trim()
    .toLowerCase()
    .replace(/[^\p{Letter}\p{Number}\p{Mark} _-]/gu, "")
    .replace(/ /g, "-")

// Full links rather than the sidebar's `base`: an empty link, the section's index page, counts as no
// link there.
type Entry = [text: string, page: string] | [text: string, folder: string, items: Entry[]]

const entries = (base: string, items: Entry[]): DefaultTheme.SidebarItem[] =>
  items.map(([text, page, children]) =>
    children ? { text, items: entries(base + page, children) } : { text, link: base + page }
  )

const section = (text: string, base: string, items: Entry[]) => [
  { text, items: entries(base, items) },
]

export default defineConfig({
  title: "ginfra",
  description: "Scan AWS infrastructure and render it as an interactive architecture diagram.",
  srcDir: "en",
  base: process.env.DOCS_BASE ?? "/",
  cleanUrls: true,
  head: [["link", { rel: "icon", href: `data:image/svg+xml,${encodeURIComponent(icon)}` }]],
  markdown: { anchor: { slugify: githubAnchor } },
  themeConfig: {
    nav: [
      { text: "Inspector", link: "/inspector/", activeMatch: "/inspector/" },
      { text: "Snapshots", link: "/snapshots/", activeMatch: "/snapshots/" },
      { text: "Viewer", link: "/viewer/", activeMatch: "/viewer/" },
      { text: "Contributing", link: "/contributing/", activeMatch: "/contributing/" },
    ],
    socialLinks: [{ icon: "github", link: "https://github.com/cimourdain/ginfra" }],
    sidebar: {
      "/inspector/": section("Inspector", "/inspector/", [
        ["Usage", ""],
        ["Configuration", "configuration"],
        [
          "AWS",
          "aws/",
          [
            ["Scan an account", ""],
            ["Configuration", "configuration"],
            ["What is collected", "post-processing"],
          ],
        ],
      ]),
      "/snapshots/": section("Snapshots", "/snapshots/", [
        ["Format", ""],
        ["AWS", "aws"],
      ]),
      "/viewer/": section("Viewer", "/viewer/", [
        ["Overview", ""],
        ["Features", "features"],
        ["Viewer configuration", "viewer-configuration"],
        ["Diagram configuration", "configuration"],
        [
          "AWS",
          "aws/",
          [
            ["Features", "features"],
            ["S3 storage", "s3"],
            ["Generated links", "links"],
            ["Groups and links", "groups-and-links"],
            ["Deploy as a Lambda", "lambda"],
          ],
        ],
      ]),
      "/contributing/": section("Contributing", "/contributing/", [
        ["Development and releases", ""],
        ["Models", "models"],
      ]),
    },
    outline: { level: [2, 3] },
    search: { provider: "local" },
  },
})
