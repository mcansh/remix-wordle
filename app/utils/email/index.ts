import { env } from "#app/env.ts"

import { createConsoleTransport } from "./console.ts"
import { createSesTransport } from "./ses.ts"
import type { EmailMessage, EmailTransport } from "./types.ts"

export type { EmailMessage, EmailTransport }

export type EmailTransportConfig = {
	nodeEnv: string
	region: string
	accessKeyId?: string
	secretAccessKey?: string
	configurationSet?: string
	replyTo?: string
}

export function getEmailFromAddress() {
	return env.EMAIL_FROM
}

export function resolveEmailTransport(config: EmailTransportConfig): EmailTransport {
	let accessKeyId = config.accessKeyId?.trim()
	let secretAccessKey = config.secretAccessKey?.trim()
	if (accessKeyId && secretAccessKey) {
		return createSesTransport({
			region: config.region.trim() || "us-east-1",
			accessKeyId,
			secretAccessKey,
			configurationSet: config.configurationSet,
			replyTo: config.replyTo,
		})
	}

	if (config.nodeEnv === "production") {
		throw new Error(
			"AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY are required in production to send email",
		)
	}

	return createConsoleTransport()
}

export function getEmailTransport(): EmailTransport {
	return resolveEmailTransport({
		nodeEnv: env.NODE_ENV,
		region: env.AWS_REGION,
		accessKeyId: env.AWS_ACCESS_KEY_ID,
		secretAccessKey: env.AWS_SECRET_ACCESS_KEY,
		configurationSet: env.AWS_SES_CONFIGURATION_SET,
		replyTo: env.EMAIL_REPLY_TO,
	})
}

export async function sendEmail(message: EmailMessage) {
	await getEmailTransport().send(message)
}
