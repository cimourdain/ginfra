// Shared ESLint rule constants — imported by packages/inspector/eslint.config.js and packages/viewer/eslint.config.js.
// No external plugin imports here; each project resolves plugins from its own node_modules.

export const sharedIgnores = { ignores: ["**/dist/**", "**/node_modules/**", "**/public/**"] }

export const sharedTypeScriptRules = {
  rules: {
    "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
    "@typescript-eslint/explicit-function-return-type": "off",
    "@typescript-eslint/no-explicit-any": "warn",
  },
}

export const sharedVueRules = {
  rules: {
    "vue/multi-word-component-names": "off",
  },
}
