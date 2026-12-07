import tseslint from "typescript-eslint"
import eslintConfigPrettier from "eslint-config-prettier"
import { sharedIgnores, sharedTypeScriptRules } from "../../eslint.config.mjs"

export default [
  sharedIgnores,
  ...tseslint.configs.recommended,
  sharedTypeScriptRules,
  eslintConfigPrettier,
]
