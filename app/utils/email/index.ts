import { env } from "#app/env.ts"

import { readEmailConfig, resolveSesOptions } from "./config.ts"
import type { EmailTransportConfig } from "./config.ts"
import { createConsoleTransport } from "./console.ts"
import { createSesTransport } from "./ses.ts"
import type { EmailMessage, EmailTransport } from "./types.ts"

export type { EmailMessage, EmailTransport }

export type { EmailTransportConfig }

export function getEmailFromAddress() {
	return env.EMAIL_FROM
}

export function resolveEmailTransport(config: EmailTransportConfig): EmailTransport {
	let options = resolveSesOptions(config)
	if (options) return createSesTransport(options)

	if (config.nodeEnv === "production") {
		throw new Error(
			"AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY are required in production to send email",
		)
	}

	return createConsoleTransport()
}

export function getEmailTransport(): EmailTransport {
	return resolveEmailTransport(readEmailConfig(env))
}

export async function sendEmail(message: EmailMessage) {
	await getEmailTransport().send(message)
}
