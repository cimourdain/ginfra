/** Wording of a link seen from its target ("A triggers B" → B is "triggered by" A). */
const MIRRORS: Record<string, string> = {
  "grants access to": "access granted by",
  triggers: "triggered by",
  "routes to": "routed from",
  "serves via": "serves",
  accesses: "accessed by",
  "can access": "can be accessed by",
  "record of": "has record",
  "stage of": "has stage",
  assumes: "assumed by",
  "publishes to": "receives from",
  "redrives to": "redriven from",
  "runs in": "hosts",
  "protected by": "protects",
  uses: "used by",
  "authorized by": "authorizes",
  includes: "included in",
  throttles: "throttled by",
  exposes: "exposed by",
}

/** Label shown at the end of a link, mirroring the one shown at its start. */
export const mirrorLabel = (label: string): string | undefined => MIRRORS[label]
