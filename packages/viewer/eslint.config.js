import tseslint from "typescript-eslint"
import pluginVue from "eslint-plugin-vue"
import eslintConfigPrettier from "eslint-config-prettier"
import { sharedIgnores, sharedTypeScriptRules, sharedVueRules } from "../../eslint.config.mjs"

export default [
  sharedIgnores,
  ...tseslint.configs.recommended,
  ...pluginVue.configs["flat/recommended"],
  {
    files: ["**/*.vue"],
    languageOptions: {
      parserOptions: {
        parser: tseslint.parser,
        sourceType: "module",
      },
    },
  },
  sharedTypeScriptRules,
  sharedVueRules,
  eslintConfigPrettier,
]
