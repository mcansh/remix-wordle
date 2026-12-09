import { expect } from "remix/assert"
import { describe, it } from "remix/test"

import { router } from "#app/router.ts"

describe("health", () => {
	it("returns OK without requesting the public host", async () => {
		let calls: Array<string> = []
		let original = globalThis.fetch
		globalThis.fetch = async (input, init) => {
			calls.push(String(input))
			return original(input, init)
		}

		try {
			let response = await router.fetch("https://wordle.mcan.sh/health", {
				headers: { "X-Forwarded-Host": "wordle.mcan.sh" },
			})

			expect(response.status).toBe(200)
			expect(await response.text()).toBe("OK")
			expect(calls.some((url) => url.includes("wordle.mcan.sh"))).toBe(false)
		} finally {
			globalThis.fetch = original
		}
	})
})
