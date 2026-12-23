import type { EmailMessage, EmailTransport } from "./types.ts"

export function createConsoleTransport(): EmailTransport {
	return {
		async send(message: EmailMessage) {
			console.log(
				[
					"Password reset email (console transport)",
					`From: ${message.from}`,
					`To: ${message.to}`,
					`Subject: ${message.subject}`,
					message.text,
				].join("\n"),
			)
		},
	}
}
