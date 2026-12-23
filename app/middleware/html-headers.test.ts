import { expect } from "remix/assert"
import { createRouter } from "remix/router"
import { describe, it, mock } from "remix/test"

import { ROBOTS_NOINDEX, SITE_DESCRIPTION } from "#app/constants.ts"
import { router as appRouter } from "#app/router.ts"
import { assertContains } from "#test/helpers.ts"

import { htmlHeaders, isHtmlContentType } from "./html-headers.ts"

function createNext(response: Response) {
	return mock.fn(() => Promise.resolve(response))
}

type HtmlHeadersMiddleware = ReturnType<typeof htmlHeaders>

function invokeHtmlHeaders(next: ReturnType<typeof createNext>) {
	let middleware = htmlHeaders()
	return middleware(
		{} as unknown as Parameters<HtmlHeadersMiddleware>[0],
		next as unknown as Parameters<HtmlHeadersMiddleware>[1],
	)
}

function assertResponse(response: unknown): asserts response is Response {
	if (!(response instanceof Response)) {
		throw new Error("Expected a Response object")
	}
}

describe("isHtmlContentType", () => {
	it("matches HTML content types", () => {
		expect(isHtmlContentType("text/html")).toBe(true)
		expect(isHtmlContentType("text/html; charset=UTF-8")).toBe(true)
		expect(isHtmlContentType("TEXT/HTML")).toBe(true)
	})

	it("does not match API or static asset content types", () => {
		expect(isHtmlContentType(null)).toBe(false)
		expect(isHtmlContentType("text/plain")).toBe(false)
		expect(isHtmlContentType("application/json")).toBe(false)
		expect(isHtmlContentType("text/css")).toBe(false)
		expect(isHtmlContentType("text/javascript")).toBe(false)
		expect(isHtmlContentType("image/png")).toBe(false)
		expect(isHtmlContentType("application/xml")).toBe(false)
	})
})

describe("htmlHeaders", () => {
	it("sets X-Robots-Tag on HTML responses", async () => {
		let next = createNext(
			new Response("<html></html>", {
				headers: { "Content-Type": "text/html; charset=UTF-8" },
			}),
		)

		let result = await invokeHtmlHeaders(next)

		assertResponse(result)
		expect(result.headers.get("X-Robots-Tag")).toBe(ROBOTS_NOINDEX)
		expect(await result.text()).toBe("<html></html>")
	})

	it("preserves an explicit cache policy while defaulting the robots tag", async () => {
		let result = await invokeHtmlHeaders(
			createNext(
				new Response("private page", {
					headers: { "Content-Type": "text/html", "Cache-Control": "no-store" },
				}),
			),
		)

		assertResponse(result)
		expect(result.headers.get("Cache-Control")).toBe("no-store")
		expect(result.headers.get("X-Robots-Tag")).toBe(ROBOTS_NOINDEX)
	})

	it("keeps an X-Robots-Tag the page already set", async () => {
		let next = createNext(
			new Response("<html></html>", {
				headers: {
					"Content-Type": "text/html; charset=UTF-8",
					"X-Robots-Tag": "index, follow",
				},
			}),
		)

		let result = await invokeHtmlHeaders(next)

		assertResponse(result)
		expect(result.headers.get("X-Robots-Tag")).toBe("index, follow")
	})

	it("does not set X-Robots-Tag on plain text API responses", async () => {
		let next = createNext(new Response("OK"))

		let result = await invokeHtmlHeaders(next)

		assertResponse(result)
		expect(result.headers.get("X-Robots-Tag")).toBeNull()
		expect(await result.text()).toBe("OK")
	})

	it("does not set X-Robots-Tag on JSON API responses", async () => {
		let next = createNext(Response.json({ ok: true }))

		let result = await invokeHtmlHeaders(next)

		assertResponse(result)
		expect(result.headers.get("X-Robots-Tag")).toBeNull()
	})

	it("does not set X-Robots-Tag on static asset responses", async () => {
		let next = createNext(
			new Response("body{}", {
				headers: { "Content-Type": "text/css" },
			}),
		)

		let result = await invokeHtmlHeaders(next)

		assertResponse(result)
		expect(result.headers.get("X-Robots-Tag")).toBeNull()
	})

	it("applies the header through a real router only to HTML", async () => {
		let router = createRouter({
			middleware: [htmlHeaders()],
		})

		router.map("*", (context) => {
			if (context.url.pathname === "/api") {
				return Response.json({ ok: true })
			}

			if (context.url.pathname === "/app.css") {
				return new Response("body{}", { headers: { "Content-Type": "text/css" } })
			}

			return new Response("<!DOCTYPE html><title>ok</title>", {
				headers: { "Content-Type": "text/html; charset=UTF-8" },
			})
		})

		let html = await router.fetch(new Request("http://localhost/login"))
		expect(html.headers.get("X-Robots-Tag")).toBe(ROBOTS_NOINDEX)
		expect(html.headers.get("Cache-Control")).toBe("private")
		expect(html.headers.get("Content-Type")).toMatch(/text\/html/i)

		let api = await router.fetch(new Request("http://localhost/api"))
		expect(api.headers.get("X-Robots-Tag")).toBeNull()
		expect(api.headers.get("Cache-Control")).toBeNull()
		expect(api.headers.get("Content-Type")).toMatch(/application\/json/i)

		let asset = await router.fetch(new Request("http://localhost/app.css"))
		expect(asset.headers.get("X-Robots-Tag")).toBeNull()
		expect(asset.headers.get("Cache-Control")).toBeNull()
		expect(asset.headers.get("Content-Type")).toMatch(/text\/css/i)
	})
})

describe("HTML document indexing", () => {
	it("adds robots meta, description, title, and X-Robots-Tag on HTML pages", async () => {
		let response = await appRouter.fetch("https://wordle.mcan.sh/login")

		expect(response.status).toBe(200)
		expect(response.headers.get("Content-Type")).toMatch(/text\/html/i)
		expect(response.headers.get("X-Robots-Tag")).toBe(ROBOTS_NOINDEX)

		let html = await response.text()
		assertContains(html, "<title>Login - Remix Wordle</title>")
		assertContains(html, `name="robots"`)
		assertContains(html, ROBOTS_NOINDEX)
		assertContains(html, `name="description"`)
		assertContains(html, SITE_DESCRIPTION)
	})

	it("does not send X-Robots-Tag on non-HTML redirects", async () => {
		let response = await appRouter.fetch("https://wordle.mcan.sh/logout", {
			method: "POST",
			redirect: "manual",
		})

		expect(response.status).toBe(302)
		expect(response.headers.get("X-Robots-Tag")).toBeNull()
	})
})
