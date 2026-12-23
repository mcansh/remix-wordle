import { defineConfig } from "oxfmt"

import { SHARED_IGNORE_PATTERNS } from "./oxlint.config.ts"

export default defineConfig({
	ignorePatterns: SHARED_IGNORE_PATTERNS,
	sortImports: true,
	sortPackageJson: true,
	sortTailwindcss: true,
	semi: false,
	useTabs: true,
})
