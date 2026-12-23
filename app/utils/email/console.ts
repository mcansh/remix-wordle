import type { EmailMessage, EmailTransport } from "./types.ts"

export function createConsoleTransport(): EmailTransport {
	return {
		async send(message: EmailMessage) {
			let lines = [
				"Password reset email (console transport)",
				`From: ${message.from}`,
				`To: ${message.to}`,
			]
			if (message.replyTo) {
				let replyTo = Array.isArray(message.replyTo) ? message.replyTo.join(", ") : message.replyTo
				lines.push(`Reply-To: ${replyTo}`)
			}
			lines.push(`Subject: ${message.subject}`, message.text)
			console.log(lines.join("\n"))
		},
	}
}
