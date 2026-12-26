const dbMock = new URL("./mocks/db.ts", import.meta.url).href
const bcryptMock = new URL("./mocks/bcryptjs.ts", import.meta.url).href
const assetsStub = new URL("./stubs/assets.ts", import.meta.url).href
const assetStub = new URL("./stubs/asset.ts", import.meta.url).href

export async function resolve(specifier, context, nextResolve) {
	if (specifier === "bcryptjs") {
		return { url: bcryptMock, shortCircuit: true }
	}

	if (
		specifier.includes("?url") ||
		specifier.includes("?assets=") ||
		/\.(svg|css)(\?|$)/.test(specifier)
	) {
		return { url: assetStub, shortCircuit: true }
	}

	let resolved
	try {
		resolved = await nextResolve(specifier, context)
	} catch (error) {
		if (specifier.includes("?") || /\.(svg|css)$/.test(specifier)) {
			return { url: assetStub, shortCircuit: true }
		}
		throw error
	}

	if (resolved.url.split("?")[0].endsWith("/app/assets.ts")) {
		return { url: assetsStub, shortCircuit: true }
	}

	if (resolved.url.includes("/app/utils/db.ts") && process.env.WORDLE_POSTGRES_TEST !== "1") {
		return { url: dbMock, shortCircuit: true }
	}

	if (resolved.url.split("?")[0].endsWith(".json")) {
		return {
			...resolved,
			importAttributes: { ...resolved.importAttributes, type: "json" },
		}
	}

	return resolved
}
