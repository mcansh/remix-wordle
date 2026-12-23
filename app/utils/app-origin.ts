import { SITE_ORIGIN } from "#app/constants.ts"
import { env } from "#app/env.ts"

export function resolveAppOrigin(options: {
	requestOrigin: string
	appUrl?: string
	nodeEnv: string
	siteOrigin: string
}) {
	let configured = options.appUrl?.trim().replace(/\/$/, "")
	if (configured) {
		if (options.nodeEnv === "production" && !configured.startsWith("https://")) {
			throw new Error("APP_URL must use https in production")
		}
		return configured
	}

	if (options.nodeEnv === "production") {
		return options.siteOrigin
	}

	return options.requestOrigin
}

export function getAppOrigin(requestUrl: URL) {
	return resolveAppOrigin({
		requestOrigin: requestUrl.origin,
		appUrl: env.APP_URL,
		nodeEnv: env.NODE_ENV,
		siteOrigin: SITE_ORIGIN,
	})
}
