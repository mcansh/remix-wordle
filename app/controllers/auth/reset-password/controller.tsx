import * as s from "remix/data-schema"
import type { Controller } from "remix/router"

import { Document } from "#app/components/document.tsx"
import { flashResetPasswordError } from "#app/controllers/auth/flash.ts"
import { resetPassword, resetPasswordSchema } from "#app/models/user.ts"
import type { routes } from "#app/routes.ts"
import { render } from "#app/utils/render.ts"

import { ResetPasswordConfirmed } from "./confirmed-page.tsx"
import { ResetPasswordForm } from "./reset-page.tsx"

export const resetPasswordController = {
	actions: {
		index(context) {
			let session = context.session
			let token = context.params.token
			let error = session.get("error")

			return render(
				<Document url={context.url} head={<title>Reset Password - Remix Wordle</title>}>
					<ResetPasswordForm token={token} error={error} />
				</Document>,
			)
		},

		async action(context) {
			let result = s.parseSafe(resetPasswordSchema, context.formData)

			if (result.success === false) {
				return flashResetPasswordError(
					context.session,
					context.params.token,
					"Password must be at least 10 characters long.",
				)
			}

			if (result.value.password !== result.value.confirmPassword) {
				return flashResetPasswordError(
					context.session,
					context.params.token,
					"Passwords do not match.",
				)
			}

			let success = await resetPassword(context.params.token, result.value.password)

			if (!success) {
				return flashResetPasswordError(
					context.session,
					context.params.token,
					"Invalid or expired reset token.",
				)
			}

			return render(
				<Document url={context.url} head={<title>Reset Password - Remix Wordle</title>}>
					<ResetPasswordConfirmed />
				</Document>,
			)
		},
	},
} satisfies Controller<typeof routes.auth.resetPassword>
