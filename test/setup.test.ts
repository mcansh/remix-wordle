import { expect } from "remix/assert"
import { after, describe, it } from "remix/test"

import { stubEnv, unstubAllEnv } from "./setup.ts"

describe("stubEnv", () => {
	let key = "WORDLE_TEST_" + crypto.randomUUID()
	let original = process.env.NODE_ENV

	after(() => {
		expect(process.env.NODE_ENV).toBe(original)
		expect(Object.hasOwn(process.env, key)).toBe(false)
	})

	it("restores the first values after repeated overrides and deletions", () => {
		stubEnv("NODE_ENV", "production")
		expect(process.env.NODE_ENV).toBe("production")
		stubEnv("NODE_ENV", undefined)
		expect(Object.hasOwn(process.env, "NODE_ENV")).toBe(false)
		stubEnv(key, "one")
		stubEnv(key, "two")
		expect(process.env[key]).toBe("two")

		unstubAllEnv()
		expect(process.env.NODE_ENV).toBe(original)
		expect(Object.hasOwn(process.env, key)).toBe(false)
	})

	it("can start a new set of overrides after a manual reset", () => {
		stubEnv(key, "first")
		unstubAllEnv()
		process.env[key] = ""
		try {
			stubEnv(key, undefined)
			unstubAllEnv()
			expect(process.env[key]).toBe("")
			unstubAllEnv()
			expect(process.env[key]).toBe("")
		} finally {
			delete process.env[key]
		}
	})

	it("automatically restores overrides when the test ends", () => {
		stubEnv("NODE_ENV", "development")
		stubEnv(key, "temporary")
	})
})
