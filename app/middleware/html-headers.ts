import type { Middleware } from "remix/router"

import { ROBOTS_NOINDEX } from "#app/constants.ts"

export function isHtmlContentType(contentType: string | null): boolean {
	if (contentType == null) return false
	return contentType.toLowerCase().includes("text/html")
}

export function htmlHeaders(): Middleware {
	return async (_context, next) => {
		let response = await next()
		if (!(response instanceof Response)) return response
		if (!isHtmlContentType(response.headers.get("Content-Type"))) return response
		let headers = new Headers(response.headers)
		if (!headers.has("Cache-Control")) headers.set("Cache-Control", "private")
		if (!headers.has("X-Robots-Tag")) headers.set("X-Robots-Tag", ROBOTS_NOINDEX)

		return new Response(response.body, {
			headers,
			status: response.status,
			statusText: response.statusText,
		})
	}
}
