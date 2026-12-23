import bcrypt from "bcryptjs"
import * as s from "remix/data-schema"
import { email, minLength } from "remix/data-schema/checks"
import * as f from "remix/data-schema/form-data"

import type { User } from "#app/generated/prisma/client.ts"
import { db } from "#app/utils/db.ts"

export const joinSchema = f.object({
	email: f.field(s.string().pipe(email())),
	username: f.field(s.string().pipe(minLength(1))),
	password: f.field(s.string().pipe(minLength(10))),
})

export async function getUserByEmail(email: User["email"]) {
	return db.user.findUnique({ where: { email } })
}

export async function createUser(user: {
	username: User["username"]
	email: User["email"]
	password: User["password"]
}) {
	let hashedPassword = await bcrypt.hash(user.password, 10)

	return db.user.create({
		data: {
			username: user.username,
			email: user.email,
			password: hashedPassword,
		},
	})
}
