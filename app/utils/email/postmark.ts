import type { EmailMessage, EmailTransport } from "./types.ts"

const POSTMARK_EMAIL_URL = "https://api.postmarkapp.com/email"

export function createPostmarkTransport(serverToken: string): EmailTransport {
	return {
		async send(message: EmailMessage) {
			let response = await fetch(POSTMARK_EMAIL_URL, {
				method: "POST",
				headers: {
					Accept: "application/json",
					"Content-Type": "application/json",
					"X-Postmark-Server-Token": serverToken,
				},
				body: JSON.stringify({
					From: message.from,
					To: message.to,
					Subject: message.subject,
					TextBody: message.text,
					...(message.html ? { HtmlBody: message.html } : {}),
					MessageStream: "outbound",
				}),
			})

			if (!response.ok) {
				let detail = await response.text()
				throw new Error(`Postmark rejected the email (${response.status}): ${detail}`)
			}
		},
	}
}
