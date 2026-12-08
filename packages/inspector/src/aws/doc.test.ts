import assert from "node:assert/strict"
import { readdirSync, readFileSync } from "node:fs"
import { describe, it } from "node:test"
import { GLOBAL_COLLECTORS, REGIONAL_COLLECTORS } from "./collectors/index.js"

const doc = readFileSync(
  new URL("../../../../docs/en/inspector/aws/post-processing.md", import.meta.url),
  "utf8"
)
const collectorsDir = new URL("./collectors/", import.meta.url)

describe("docs/en/inspector/aws/post-processing.md", () => {
  it("has a section for every collector", () => {
    for (const name of [...Object.keys(REGIONAL_COLLECTORS), ...Object.keys(GLOBAL_COLLECTORS)]) {
      assert.ok(doc.includes(`\`${name}\``), `collector "${name}" is not in the document`)
    }
  })

  it("names every SDK command the collectors call", () => {
    const sources = [...readdirSync(collectorsDir), "../inspect.ts", "../unsupported.ts"]
    for (const file of sources) {
      const source = readFileSync(new URL(file, collectorsDir), "utf8")
      for (const [, command] of source.matchAll(/new (\w+)Command\(/g)) {
        assert.ok(doc.includes(command), `command ${command} (${file}) is not in the document`)
      }
    }
  })
})
