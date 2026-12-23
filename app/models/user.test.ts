import { expect } from "remix/assert"
import { beforeEach, describe, it } from "remix/test"

import { getRedisKeys, getRedisTtl, getRedisValue, resetDbMocks } from "#test/mocks/db.ts"

import { createPasswordResetToken, resetPassword } from "./user.ts"

describe("password reset tokens", () => {
	beforeEach(() => {
		resetDbMocks()
	})

	it("returns null when the email does not match a user", async () => {
		let ticket = await createPasswordResetToken("missing@example.com")
		expect(ticket).toBeNull()
		expect(getRedisKeys().length).toBe(0)
	})

	it("stores only the token hash with a one-hour TTL", async () => {
		let ticket = await createPasswordResetToken("testuser@example.com")
		expect(ticket).toBeTruthy()
		let keys = getRedisKeys()
		expect(keys.length).toBe(1)
		expect(keys[0]?.startsWith("password-reset:")).toBe(true)
		expect(keys[0]).not.toContain(ticket!.token)
		expect(getRedisValue(keys[0]!)).toBe("user-test")
		expect(getRedisTtl(keys[0]!)).toBe(3600)
	})

	it("updates the password and consumes the token", async () => {
		let ticket = await createPasswordResetToken("testuser@example.com")
		let updated = await resetPassword(ticket!.token, "brandnewpassword")
		expect(updated).toBe(true)
		expect(getRedisKeys().length).toBe(0)
		expect(await resetPassword(ticket!.token, "anotherpassword")).toBe(false)
	})

	it("does not consume the token when the new password is too short", async () => {
		let ticket = await createPasswordResetToken("testuser@example.com")
		expect(await resetPassword(ticket!.token, "short")).toBe(false)
		expect(await resetPassword(ticket!.token, "brandnewpassword")).toBe(true)
	})
})
