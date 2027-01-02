import { createHash, randomBytes } from "node:crypto"

import bcrypt from "bcryptjs"
import * as s from "remix/data-schema"
import { email, minLength } from "remix/data-schema/checks"
import * as f from "remix/data-schema/form-data"

import type { User } from "#app/generated/prisma/client.ts"
import { normalizeEmail } from "#app/utils/auth-session.ts"
import { db, redis } from "#app/utils/db.ts"

const PASSWORD_RESET_TTL_SECONDS = 3600
const PASSWORD_RESET_COOLDOWN_SECONDS = 60
const PASSWORD_HASH_ROUNDS = 10

export const joinSchema = f.object({
	email: f.field(s.string().transform(normalizeEmail).pipe(email())),
	username: f.field(
		s
			.string()
			.transform((value) => value.trim())
			.pipe(minLength(1)),
	),
	password: f.field(s.string().pipe(minLength(10))),
})

export const resetPasswordSchema = f.object({
	password: f.field(s.string().pipe(minLength(10))),
	confirmPassword: f.field(s.string().pipe(minLength(10))),
})

export function normalizeUsername(username: string) {
	return username.trim()
}

export async function getUserByEmail(email: User["email"]) {
	return db.user.findUnique({ where: { email: normalizeEmail(email) } })
}

export async function getUserByUsername(username: User["username"]) {
	return db.user.findFirst({
		where: { username: { equals: normalizeUsername(username), mode: "insensitive" } },
	})
}

export async function createUser(user: {
	username: User["username"]
	email: User["email"]
	password: User["password"]
}) {
	let hashedPassword = await bcrypt.hash(user.password, PASSWORD_HASH_ROUNDS)

	return db.user.create({
		data: {
			username: normalizeUsername(user.username),
			email: normalizeEmail(user.email),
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
	let normalizedEmail = normalizeEmail(email)
	let user = await getUserByEmail(normalizedEmail)
	if (user == null) {
		return null
	}

	let cooldownOwner = randomBytes(16).toString("hex")
	let cooldown = await redis.set(
		passwordResetCooldownKey(normalizedEmail),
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

const REPLACE_PASSWORD_RESET_POINTER = `
if redis.call("EXISTS", "password-reset:" .. ARGV[1]) == 0 then
	return redis.call("GET", KEYS[1])
end
local previous = redis.call("GET", KEYS[1])
redis.call("SET", KEYS[1], ARGV[1], "EX", ARGV[2])
if previous and previous ~= ARGV[1] then
	redis.call("DEL", "password-reset:" .. previous)
end
return previous
`

export async function confirmPasswordResetDelivery(userId: string, token: string) {
	let tokenHash = hashPasswordResetToken(token)
	await redis.eval(
		REPLACE_PASSWORD_RESET_POINTER,
		1,
		passwordResetUserKey(userId),
		tokenHash,
		PASSWORD_RESET_TTL_SECONDS,
	)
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
	let tokenKey = `password-reset:${tokenHash}`
	let ttl = await redis.ttl(tokenKey)
	let userId = await redis.getdel(tokenKey)
	if (userId == null) {
		return false
	}

	let hashedPassword = await bcrypt.hash(newPassword, PASSWORD_HASH_ROUNDS)
	let updated
	try {
		updated = await db.user.update({
			where: { id: userId },
			data: { password: hashedPassword },
		})
	} catch (error) {
		if (ttl > 0) {
			await redis.set(tokenKey, userId, "EX", ttl)
		} else {
			await redis.set(tokenKey, userId)
		}
		throw error
	}

	if (updated != null) {
		let currentHash = await redis.get(passwordResetUserKey(userId))
		if (currentHash === tokenHash) {
			await redis.del(passwordResetUserKey(userId))
		}
	}

	return updated != null
}
