import { createHash, randomBytes } from "node:crypto"

import bcrypt from "bcryptjs"
import * as s from "remix/data-schema"
import { email, minLength } from "remix/data-schema/checks"
import * as f from "remix/data-schema/form-data"

import type { User } from "#app/generated/prisma/client.ts"
import { db, redis } from "#app/utils/db.ts"

const PASSWORD_RESET_TTL_SECONDS = 3600
const PASSWORD_RESET_COOLDOWN_SECONDS = 60
const PASSWORD_HASH_ROUNDS = 10

export const joinSchema = f.object({
	email: f.field(s.string().pipe(email())),
	username: f.field(s.string().pipe(minLength(1))),
	password: f.field(s.string().pipe(minLength(10))),
})

export const resetPasswordSchema = f.object({
	password: f.field(s.string().pipe(minLength(10))),
	confirmPassword: f.field(s.string().pipe(minLength(10))),
})

export async function getUserByEmail(email: User["email"]) {
	return db.user.findUnique({ where: { email } })
}

export async function createUser(user: {
	username: User["username"]
	email: User["email"]
	password: User["password"]
}) {
	let hashedPassword = await bcrypt.hash(user.password, PASSWORD_HASH_ROUNDS)

	return db.user.create({
		data: {
			username: user.username,
			email: user.email,
			password: hashedPassword,
		},
	})
}

function hashPasswordResetToken(token: string) {
	return createHash("sha256").update(token).digest("hex")
}

function passwordResetUserKey(userId: string) {
	return `password-reset-user:${userId}`
}

function passwordResetCooldownKey(email: string) {
	return `password-reset-cooldown:${createHash("sha256").update(email).digest("hex")}`
}

export async function createPasswordResetToken(email: string) {
	let user = await getUserByEmail(email)
	if (user == null) {
		return null
	}

	let cooldownOwner = randomBytes(16).toString("hex")
	let cooldown = await redis.set(
		passwordResetCooldownKey(email),
		cooldownOwner,
		"EX",
		PASSWORD_RESET_COOLDOWN_SECONDS,
		"NX",
	)
	if (cooldown !== "OK") {
		return null
	}

	let token = randomBytes(32).toString("base64url")
	let tokenHash = hashPasswordResetToken(token)
	await redis.set(`password-reset:${tokenHash}`, user.id, "EX", PASSWORD_RESET_TTL_SECONDS)

	return { token, user, cooldownOwner }
}

export async function confirmPasswordResetDelivery(userId: string, token: string) {
	let tokenHash = hashPasswordResetToken(token)
	let previousHash = await redis.get(passwordResetUserKey(userId))
	await redis.set(passwordResetUserKey(userId), tokenHash, "EX", PASSWORD_RESET_TTL_SECONDS)
	if (previousHash && previousHash !== tokenHash) {
		await redis.del(`password-reset:${previousHash}`)
	}
}

export async function discardPasswordResetToken(
	email: string,
	userId: string,
	token: string,
	cooldownOwner: string,
) {
	let tokenHash = hashPasswordResetToken(token)
	await redis.del(`password-reset:${tokenHash}`)
	let currentHash = await redis.get(passwordResetUserKey(userId))
	if (currentHash === tokenHash) {
		await redis.del(passwordResetUserKey(userId))
	}
	let cooldownKey = passwordResetCooldownKey(email)
	if ((await redis.get(cooldownKey)) === cooldownOwner) {
		await redis.del(cooldownKey)
	}
}

export async function resetPassword(token: string, newPassword: string) {
	if (newPassword.length < 10) {
		return false
	}

	let tokenHash = hashPasswordResetToken(token)
	let userId = await redis.getdel(`password-reset:${tokenHash}`)
	if (userId == null) {
		return false
	}

	let hashedPassword = await bcrypt.hash(newPassword, PASSWORD_HASH_ROUNDS)
	let updated = await db.user.update({
		where: { id: userId },
		data: { password: hashedPassword },
	})

	if (updated != null) {
		let currentHash = await redis.get(passwordResetUserKey(userId))
		if (currentHash === tokenHash) {
			await redis.del(passwordResetUserKey(userId))
		}
	}

	return updated != null
}
