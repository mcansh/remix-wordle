import { expect } from "remix/assert"
import { afterEach, beforeEach, describe, it } from "remix/test"

import { router } from "#app/router.ts"
import { db, resetDbMocks } from "#test/mocks/db.ts"

const originalFetch = globalThis.fetch
const healthUrl = "http://wordle.test/health"

function healthRequest() {
	let url = new URL(healthUrl)
	return new Request(url, { headers: { host: url.host } })
}

type CapturedRequest = {
	href: string
	method: string
}

function installFetch(status: number) {
	let calls: Array<CapturedRequest> = []
	globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
		let request = new Request(input, init)
		calls.push({ href: request.url, method: request.method })
		return new Response(null, { status })
	}
	return calls
}

describe("health", () => {
	beforeEach(() => {
		resetDbMocks()
	})

	afterEach(() => {
		globalThis.fetch = originalFetch
	})

	it("returns OK when the database ping and HEAD request succeed", async () => {
		db.$queryRaw.mock.mockImplementation(async () => [{ "?column?": 1 }])
		let calls = installFetch(200)

		let response = await router.fetch(healthRequest())

		expect(response.status).toBe(200)
		expect(await response.text()).toBe("OK")
		expect(calls).toEqual([{ href: new URL("/", healthUrl).href, method: "HEAD" }])
	})

	it("returns ERROR when the database ping rejects", async (t) => {
		t.mock.method(console, "log", () => undefined)
		db.$queryRaw.mock.mockImplementation(async () => {
			throw new Error("database unavailable")
		})
		installFetch(200)

		let response = await router.fetch(healthRequest())

		expect(response.status).toBe(500)
		expect(await response.text()).toBe("ERROR")
	})

	it("returns ERROR when the HEAD request is not ok", async (t) => {
		t.mock.method(console, "log", () => undefined)
		db.$queryRaw.mock.mockImplementation(async () => [{ "?column?": 1 }])
		installFetch(503)

		let response = await router.fetch(healthRequest())

		expect(response.status).toBe(500)
		expect(await response.text()).toBe("ERROR")
	})
})
