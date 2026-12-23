import { env } from "#app/env.ts"

export function getAppOrigin(requestUrl: URL) {
	let configured = env.APP_URL?.trim()
	if (configured) {
		return configured.replace(/\/$/, "")
	}

	return requestUrl.origin
}
