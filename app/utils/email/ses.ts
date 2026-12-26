import { SESv2Client, SendEmailCommand } from "@aws-sdk/client-sesv2"

import type { EmailMessage, EmailTransport } from "./types.ts"

export type SesSendClient = {
	send(command: SendEmailCommand): Promise<unknown>
}

export type SesTransportOptions = {
	region: string
	accessKeyId: string
	secretAccessKey: string
	configurationSet?: string
	replyTo?: string | Array<string>
	client?: SesSendClient
}

export function createSesClient(options: SesTransportOptions, maxAttempts?: number) {
	return new SESv2Client({
		region: options.region,
		credentials: {
			accessKeyId: options.accessKeyId,
			secretAccessKey: options.secretAccessKey,
		},
		maxAttempts,
	})
}

export function createSesSendEmailCommand(message: EmailMessage, options: SesTransportOptions) {
	return new SendEmailCommand({
		FromEmailAddress: message.from,
		Destination: {
			ToAddresses: [message.to],
		},
		Content: {
			Simple: {
				Subject: {
					Data: message.subject,
					Charset: "UTF-8",
				},
				Body: {
					Text: {
						Data: message.text,
						Charset: "UTF-8",
					},
					...(message.html
						? {
								Html: {
									Data: message.html,
									Charset: "UTF-8",
								},
							}
						: {}),
				},
			},
		},
		...replyToAddresses(message.replyTo ?? options.replyTo),
		...configurationSetName(options.configurationSet),
	})
}

export function createSesTransport(options: SesTransportOptions): EmailTransport {
	let client = options.client ?? createSesClient(options)

	return {
		async send(message: EmailMessage) {
			try {
				await client.send(createSesSendEmailCommand(message, options))
			} catch (error) {
				let detail = error instanceof Error ? error.message : String(error)
				throw new Error(`SES rejected the email: ${detail}`)
			}
		},
	}
}

function replyToAddresses(replyTo: string | Array<string> | undefined) {
	let addresses = normalizeAddresses(replyTo)
	if (addresses.length === 0) return {}
	return { ReplyToAddresses: addresses }
}

function configurationSetName(configurationSet: string | undefined) {
	let name = configurationSet?.trim()
	if (!name) return {}
	return { ConfigurationSetName: name }
}

function normalizeAddresses(value: string | Array<string> | undefined) {
	if (value == null) return []
	let values = Array.isArray(value) ? value : value.split(",")
	return values.map((entry) => entry.trim()).filter((entry) => entry.length > 0)
}
