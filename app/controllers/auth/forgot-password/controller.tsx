import * as s from "remix/data-schema"
import { email } from "remix/data-schema/checks"
import * as f from "remix/data-schema/form-data"
import type { Controller } from "remix/router"

import { Document } from "#app/components/document.tsx"
import {
	confirmPasswordResetDelivery,
	createPasswordResetToken,
	discardPasswordResetToken,
} from "#app/models/user.ts"
import { routes } from "#app/routes.ts"
import { getAppOrigin } from "#app/utils/app-origin.ts"
import { normalizeEmail } from "#app/utils/auth-session.ts"
import { render } from "#app/utils/render.ts"

const forgotPasswordSchema = f.object({
	email: f.field(s.string().pipe(email())),
})

const GENERIC_CONFIRMATION =
	"If an account exists for that email, you will receive a link to reset your password."

export const forgotPasswordController = {
	actions: {
		index(context) {
			return render(
				<Document url={context.url} head={<title>Forgot Password - Remix Wordle</title>}>
					<main class="h-dvh">
						<form
							method="POST"
							action={routes.auth.forgotPassword.action.href()}
							class="mx-auto flex h-full w-full max-w-md flex-col items-center justify-center space-y-6 px-8"
						>
							<h1 class="w-full text-2xl font-semibold text-gray-900">Forgot Password</h1>
							<p class="w-full text-sm text-gray-600">
								Enter your email address and we will send you a link to reset your password.
							</p>
							<div class="w-full">
								<label class="block text-sm font-medium text-gray-700" for="email">
									Email address
								</label>
								<input
									type="email"
									id="email"
									name="email"
									required
									autoComplete="email"
									class="mt-1 w-full rounded border border-gray-500 px-2 py-1 text-lg"
								/>
							</div>
							<button
								type="submit"
								class="w-full rounded bg-blue-500 px-4 py-2 text-white hover:bg-blue-600 focus:bg-blue-400"
							>
								Send reset link
							</button>
							<p class="text-sm text-gray-500">
								<a href={routes.auth.login.index.href()} class="text-blue-500 underline">
									Back to login
								</a>
							</p>
						</form>
					</main>
				</Document>,
			)
		},

		async action(context) {
			context.email.assertReady()
			let origin = getAppOrigin(context.url)

			let parsed = s.parseSafe(forgotPasswordSchema, context.formData)
			if (parsed.success) {
				let email = normalizeEmail(parsed.value.email)
				let ticket = await createPasswordResetToken(email)
				if (ticket) {
					let resetPath = routes.auth.resetPassword.index.href({ token: ticket.token })
					let resetUrl = `${origin}${resetPath}`
					let delivered = false
					try {
						await context.email.send({
							to: ticket.user.email,
							from: context.email.from,
							subject: "Reset your Remix Wordle password",
							text: `Reset your password with this link:\n${resetUrl}\n\nThis link expires in 1 hour.`,
							html: `<p>Reset your password with this link:</p><p><a ses:no-track href="${resetUrl}">${resetUrl}</a></p><p>This link expires in 1 hour.</p>`,
						})
						delivered = true
					} catch (error) {
						await discardPasswordResetToken(
							email,
							ticket.user.id,
							ticket.token,
							ticket.cooldownOwner,
						)
						console.error(error)
					}

					if (delivered) {
						try {
							await confirmPasswordResetDelivery(ticket.user.id, ticket.token)
						} catch (error) {
							console.error(error)
						}
					}
				}
			}

			return render(
				<Document url={context.url} head={<title>Forgot Password - Remix Wordle</title>}>
					<main class="h-dvh">
						<div class="mx-auto flex h-full w-full max-w-md flex-col items-center justify-center space-y-6 px-8">
							<p class="w-full text-center text-gray-700">{GENERIC_CONFIRMATION}</p>
							<p class="text-sm text-gray-500">
								<a href={routes.auth.login.index.href()} class="text-blue-500 underline">
									Back to login
								</a>
							</p>
						</div>
					</main>
				</Document>,
			)
		},
	},
} satisfies Controller<typeof routes.auth.forgotPassword>
