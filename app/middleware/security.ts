import { createSecureHeaders, mergeHeaders } from "@mcansh/http-helmet"
import type { CreateSecureHeaders } from "@mcansh/http-helmet"
import type { Middleware } from "remix/router"

export function securityHeaders(config: CreateSecureHeaders): Middleware {
	return async (_context, next) => {
		let headers = createSecureHeaders(config)

		let response = await next()

		return new Response(response.body, {
			headers: mergeHeaders(response.headers, headers),
			status: response.status,
			statusText: response.statusText,
		})
	}
}
