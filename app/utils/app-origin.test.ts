import { expect } from "remix/assert"
import { describe, it } from "remix/test"

import { getAppOrigin, resolveAppOrigin } from "./app-origin.ts"

describe("getAppOrigin", () => {
	it("uses the request origin when APP_URL is unset", () => {
		expect(getAppOrigin(new URL("https://wordle.mcan.sh/forgot-password"))).toBe(
			"https://wordle.mcan.sh",
		)
	})

	it("uses the https site origin for an http upstream request in production", () => {
		expect(
			resolveAppOrigin({
				requestOrigin: "http://wordle.mcan.sh",
				nodeEnv: "production",
				siteOrigin: "https://wordle.mcan.sh",
			}),
		).toBe("https://wordle.mcan.sh")
	})

	it("uses a configured https APP_URL in production", () => {
		expect(
			resolveAppOrigin({
				requestOrigin: "http://wordle.mcan.sh",
				appUrl: "https://wordle.mcan.sh/",
				nodeEnv: "production",
				siteOrigin: "https://wordle.mcan.sh",
			}),
		).toBe("https://wordle.mcan.sh")
	})

	it("rejects an http APP_URL in production", () => {
		expect(() =>
			resolveAppOrigin({
				requestOrigin: "http://wordle.mcan.sh",
				appUrl: "http://wordle.mcan.sh",
				nodeEnv: "production",
				siteOrigin: "https://wordle.mcan.sh",
			}),
		).toThrow("APP_URL must use https in production")
	})
})
