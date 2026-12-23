import { expect } from "remix/assert"
import { beforeEach, describe, it } from "remix/test"

import { getRedisKeys, getRedisTtl, getRedisValue, redis, resetDbMocks } from "#test/mocks/db.ts"

import {
	confirmPasswordResetDelivery,
	createPasswordResetToken,
	discardPasswordResetToken,
	resetPassword,
} from "./user.ts"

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
		let tokenKeys = getRedisKeys().filter((key) => key.startsWith("password-reset:"))
		expect(tokenKeys.length).toBe(1)
		expect(tokenKeys[0]).not.toContain(ticket!.token)
		expect(getRedisValue(tokenKeys[0]!)).toBe("user-test")
		expect(getRedisTtl(tokenKeys[0]!)).toBe(3600)
	})

	it("updates the password and consumes the token", async () => {
		let ticket = await createPasswordResetToken("testuser@example.com")
		let updated = await resetPassword(ticket!.token, "brandnewpassword")
		expect(updated).toBe(true)
		expect(getRedisKeys().filter((key) => key.startsWith("password-reset:")).length).toBe(0)
		expect(await resetPassword(ticket!.token, "anotherpassword")).toBe(false)
	})

	it("does not consume the token when the new password is too short", async () => {
		let ticket = await createPasswordResetToken("testuser@example.com")
		expect(await resetPassword(ticket!.token, "short")).toBe(false)
		expect(await resetPassword(ticket!.token, "brandnewpassword")).toBe(true)
	})

	it("skips a second reset email during the cooldown", async () => {
		let first = await createPasswordResetToken("testuser@example.com")
		expect(first).toBeTruthy()
		expect(await createPasswordResetToken("testuser@example.com")).toBeNull()
		expect(await resetPassword(first!.token, "brandnewpassword")).toBe(true)
	})

	it("keeps the previous reset token until the replacement is delivered", async () => {
		let first = await createPasswordResetToken("testuser@example.com")
		await confirmPasswordResetDelivery(first!.user.id, first!.token)
		for (let key of getRedisKeys()) {
			if (key.startsWith("password-reset-cooldown:")) {
				await redis.del(key)
			}
		}
		let second = await createPasswordResetToken("testuser@example.com")
		expect(second).toBeTruthy()
		expect(await resetPassword(first!.token, "brandnewpassword")).toBe(true)
	})

	it("invalidates the previous reset token after the replacement is delivered", async () => {
		let first = await createPasswordResetToken("testuser@example.com")
		await confirmPasswordResetDelivery(first!.user.id, first!.token)
		for (let key of getRedisKeys()) {
			if (key.startsWith("password-reset-cooldown:")) {
				await redis.del(key)
			}
		}
		let second = await createPasswordResetToken("testuser@example.com")
		await confirmPasswordResetDelivery(second!.user.id, second!.token)
		expect(await resetPassword(first!.token, "brandnewpassword")).toBe(false)
		expect(await resetPassword(second!.token, "brandnewpassword")).toBe(true)
	})

	it("allows a retry after a failed delivery discards the undelivered token", async () => {
		let first = await createPasswordResetToken("testuser@example.com")
		await discardPasswordResetToken("testuser@example.com", first!.user.id, first!.token)
		expect(await resetPassword(first!.token, "brandnewpassword")).toBe(false)
		let retry = await createPasswordResetToken("testuser@example.com")
		expect(retry).toBeTruthy()
	})
})
