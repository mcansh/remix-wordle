import { createContextKey } from "remix/router"
import type { Middleware } from "remix/router"

import { getEmailFromAddress, getEmailTransport } from "#app/utils/email/index.ts"
import type { EmailMessage } from "#app/utils/email/index.ts"

export type EmailSender = {
	from: string
	assertReady(): void
	send(message: EmailMessage): Promise<void>
}

export const Email = createContextKey<EmailSender>()

export function loadEmail(): Middleware<{
	key: typeof Email
	value: EmailSender
	property: "email"
}> {
	return (context, next) => {
		context.set(
			Email,
			{
				from: getEmailFromAddress(),
				assertReady() {
					getEmailTransport()
				},
				async send(message) {
					await getEmailTransport().send(message)
				},
			},
			{ property: "email" },
		)
		return next()
	}
}
