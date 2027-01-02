import { createHash } from "node:crypto"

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

	it("lets only one overlapping reset use the same token", async () => {
		let ticket = await createPasswordResetToken("testuser@example.com")
		let results = await Promise.all([
			resetPassword(ticket!.token, "brandnewpassword"),
			resetPassword(ticket!.token, "anotherpassword"),
		])
		expect(results.filter(Boolean)).toHaveLength(1)
		expect(getRedisKeys().filter((key) => key.startsWith("password-reset:")).length).toBe(0)
	})

	it("holds a reset claim for 30 seconds while the password update is pending", async () => {
		let ticket = await createPasswordResetToken("testuser@example.com")
		let { userDb } = await import("#test/mocks/db.ts")
		let releaseUpdate = () => {}
		let markUpdateStarted = () => {}
		let updateStarted = new Promise<void>((resolve) => {
			markUpdateStarted = resolve
		})
		userDb.update.mock.mockImplementation(async () => {
			markUpdateStarted()
			await new Promise<void>((resolve) => {
				releaseUpdate = resolve
			})
			return {
				id: "user-test",
				email: "testuser@example.com",
				username: "testuser",
				password: "hashed",
				createdAt: new Date("2026-01-01T00:00:00.000Z"),
				updatedAt: new Date("2026-01-01T00:00:00.000Z"),
			}
		})
		let reset = resetPassword(ticket!.token, "brandnewpassword")
		await updateStarted
		let claimKeys = getRedisKeys().filter((key) => key.startsWith("password-reset-claim:"))
		expect(claimKeys).toHaveLength(1)
		expect(getRedisTtl(claimKeys[0]!)).toBe(30)
		releaseUpdate()
		expect(await reset).toBe(true)
		userDb.update.mock.restore()
	})

	it("lets a later reset proceed after an abandoned claim expires", async () => {
		let ticket = await createPasswordResetToken("testuser@example.com")
		let tokenHash = createHash("sha256").update(ticket!.token).digest("hex")
		let claimKey = `password-reset-claim:${tokenHash}`
		await redis.set(claimKey, "abandoned", "PX", 30_000, "NX")
		expect(await resetPassword(ticket!.token, "brandnewpassword")).toBe(false)
		await redis.del(claimKey)
		expect(await resetPassword(ticket!.token, "brandnewpassword")).toBe(true)
	})

	it("keeps the reset token when the password update fails", async () => {
		let ticket = await createPasswordResetToken("testuser@example.com")
		let { userDb } = await import("#test/mocks/db.ts")
		userDb.update.mock.mockImplementation(async () => {
			throw new Error("database unavailable")
		})
		await expect(resetPassword(ticket!.token, "brandnewpassword")).rejects.toThrow(
			"database unavailable",
		)
		let tokenKeys = getRedisKeys().filter((key) => key.startsWith("password-reset:"))
		expect(tokenKeys.length).toBe(1)
		expect(getRedisTtl(tokenKeys[0]!)).toBe(3600)
		userDb.update.mock.restore()
		expect(await resetPassword(ticket!.token, "brandnewpassword")).toBe(true)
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
		await discardPasswordResetToken(
			"testuser@example.com",
			first!.user.id,
			first!.token,
			first!.cooldownOwner,
		)
		expect(await resetPassword(first!.token, "brandnewpassword")).toBe(false)
		let retry = await createPasswordResetToken("testuser@example.com")
		expect(retry).toBeTruthy()
	})

	it("does not clear a newer cooldown when an older send fails", async () => {
		let first = await createPasswordResetToken("testuser@example.com")
		for (let key of getRedisKeys()) {
			if (key.startsWith("password-reset-cooldown:")) {
				await redis.del(key)
			}
		}
		let second = await createPasswordResetToken("testuser@example.com")
		await discardPasswordResetToken(
			"testuser@example.com",
			first!.user.id,
			first!.token,
			first!.cooldownOwner,
		)
		expect(await createPasswordResetToken("testuser@example.com")).toBeNull()
		expect(second).toBeTruthy()
	})

	it("keeps both reset links when confirmation cannot replace the token pointer", async () => {
		let first = await createPasswordResetToken("testuser@example.com")
		await confirmPasswordResetDelivery(first!.user.id, first!.token)
		for (let key of getRedisKeys()) {
			if (key.startsWith("password-reset-cooldown:")) {
				await redis.del(key)
			}
		}
		let second = await createPasswordResetToken("testuser@example.com")
		let originalEval = redis.eval
		redis.eval = (async () => {
			throw new Error("redis unavailable")
		}) as unknown as typeof redis.eval
		try {
			await expect(confirmPasswordResetDelivery(second!.user.id, second!.token)).rejects.toThrow(
				"redis unavailable",
			)
		} finally {
			redis.eval = originalEval
		}
		expect(await resetPassword(first!.token, "brandnewpassword")).toBe(true)
	})

	it("leaves one delivered reset token when confirmations overlap", async () => {
		let first = await createPasswordResetToken("testuser@example.com")
		await confirmPasswordResetDelivery(first!.user.id, first!.token)
		for (let key of getRedisKeys()) {
			if (key.startsWith("password-reset-cooldown:")) {
				await redis.del(key)
			}
		}
		let second = await createPasswordResetToken("testuser@example.com")
		for (let key of getRedisKeys()) {
			if (key.startsWith("password-reset-cooldown:")) {
				await redis.del(key)
			}
		}
		let third = await createPasswordResetToken("testuser@example.com")
		await Promise.all([
			confirmPasswordResetDelivery(second!.user.id, second!.token),
			confirmPasswordResetDelivery(third!.user.id, third!.token),
		])

		let secondWorks = await resetPassword(second!.token, "brandnewpassword")
		let thirdWorks = await resetPassword(third!.token, "anotherpassword")
		expect(secondWorks !== thirdWorks).toBe(true)
		expect(await resetPassword(first!.token, "brandnewpassword")).toBe(false)
	})

	it("keeps the latest reset token when an older confirmation is replayed", async () => {
		let first = await createPasswordResetToken("testuser@example.com")
		await confirmPasswordResetDelivery(first!.user.id, first!.token)
		for (let key of getRedisKeys()) {
			if (key.startsWith("password-reset-cooldown:")) {
				await redis.del(key)
			}
		}
		let second = await createPasswordResetToken("testuser@example.com")
		await confirmPasswordResetDelivery(second!.user.id, second!.token)
		await confirmPasswordResetDelivery(first!.user.id, first!.token)
		expect(await resetPassword(first!.token, "brandnewpassword")).toBe(false)
		expect(await resetPassword(second!.token, "brandnewpassword")).toBe(true)
	})
})
