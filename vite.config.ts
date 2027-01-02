import { loadEnvFile } from "node:process"

import { svgSprite } from "@mcansh/vite-plugin-svg-sprite"
import tailwindcss from "@tailwindcss/vite"
import { remix } from "pitlane/vite-plugin-remix"
import type { Plugin } from "vite"
import { defineConfig } from "vite"
import devtoolsJson from "vite-plugin-devtools-json"

try {
	loadEnvFile(".env")
} catch {}

export default defineConfig((config) => ({
	server: { port: 44100 },
	plugins: [
		remix(),
		devtoolsJson(),
		tailwindcss(),
		svgSprite(),
		buildWithMockDatabase({ enabled: config.mode === "e2e" }),
	],
}))

function buildWithMockDatabase({ enabled }: { enabled?: boolean } = {}): Plugin {
	if (enabled !== true) {
		return {
			name: "build-with-mock-database",
			apply: "build",
			enforce: "post",
		}
	}

	return {
		name: "build-with-mock-database",
		apply: "build",
		enforce: "post",
		config() {
			return {
				environments: {
					client: { build: { outDir: ".cache/e2e/dist/client" } },
					ssr: {
						build: {
							outDir: ".cache/e2e/dist/ssr",
							rollupOptions: { external: ["#test/mocks/db.ts"] },
						},
					},
				},
			}
		},
		load(id) {
			if (this.environment.name === "ssr" && id.endsWith("/app/utils/db.ts")) {
				return 'export { db, redis, disconnectDatabase } from "#test/mocks/db.ts"'
			}
		},
	}
}
