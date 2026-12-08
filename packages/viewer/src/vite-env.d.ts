/// <reference types="vite/client" />

/** Hashes of the code computing the diagrams (see the `pipeline-version` plugin of Vite). */
declare module "virtual:pipeline-version" {
  /** All of it. */
  const version: string
  export default version
  /** The processing of the snapshots only, which the inspector does too. */
  export const processingVersion: string
}
