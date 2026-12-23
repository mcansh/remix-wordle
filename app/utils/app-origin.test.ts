import { expect } from "remix/assert"
import { describe, it } from "remix/test"

import { getAppOrigin } from "./app-origin.ts"

describe("getAppOrigin", () => {
	it("uses the request origin when APP_URL is unset", () => {
		expect(getAppOrigin(new URL("https://wordle.mcan.sh/forgot-password"))).toBe(
			"https://wordle.mcan.sh",
		)
	})
})
