import { env } from "#app/env.ts"

import { createConsoleTransport } from "./console.ts"
import { createPostmarkTransport } from "./postmark.ts"
import type { EmailMessage, EmailTransport } from "./types.ts"

export type { EmailMessage, EmailTransport }

export function getEmailFromAddress() {
	return env.EMAIL_FROM
}

export function getEmailTransport(): EmailTransport {
	let token = env.POSTMARK_SERVER_TOKEN?.trim()
	if (token) {
		return createPostmarkTransport(token)
	}

	if (env.NODE_ENV === "production") {
		throw new Error("POSTMARK_SERVER_TOKEN is required in production to send email")
	}

	return createConsoleTransport()
}

export async function sendEmail(message: EmailMessage) {
	await getEmailTransport().send(message)
}
