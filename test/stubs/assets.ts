import type { ScriptEntry } from "pitlane/assets"

export const scriptEntry: ScriptEntry = {
	href: "/entry.browser.js",
	preloads: [],
	importMap: { imports: {} },
}

export const stylesheetHref = "/app/app.css"
export const stylesheets: Array<string> = []

export const assets = {
	async getScriptEntry() {
		return scriptEntry
	},
}
