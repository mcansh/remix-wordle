import type { Handle } from "remix/component"

import { routes } from "#app/routes.ts"

export function ResetPasswordForm(handle: Handle<{ error?: unknown; token: string }>) {
	return () => {
		let { error, token } = handle.props
		return (
			<main class="h-dvh">
				<form
					method="POST"
					action={routes.auth.resetPassword.action.href({ token })}
					class="mx-auto flex h-full w-full max-w-md flex-col items-center justify-center space-y-6 px-8"
				>
					<h1 class="w-full text-2xl font-semibold text-gray-900">Reset Password</h1>
					<p class="w-full text-sm text-gray-600">Enter your new password below.</p>
					{typeof error === "string" ? (
						<div class="w-full text-center text-red-500">{error}</div>
					) : null}
					<div class="w-full">
						<label class="block text-sm font-medium text-gray-700" for="password">
							New password
						</label>
						<input
							type="password"
							id="password"
							name="password"
							required
							autoComplete="new-password"
							class="mt-1 w-full rounded border border-gray-500 px-2 py-1 text-lg"
						/>
					</div>
					<div class="w-full">
						<label class="block text-sm font-medium text-gray-700" for="confirmPassword">
							Confirm password
						</label>
						<input
							type="password"
							id="confirmPassword"
							name="confirmPassword"
							required
							autoComplete="new-password"
							class="mt-1 w-full rounded border border-gray-500 px-2 py-1 text-lg"
						/>
					</div>
					<button
						type="submit"
						class="w-full rounded bg-blue-500 px-4 py-2 text-white hover:bg-blue-600 focus:bg-blue-400"
					>
						Reset password
					</button>
					<p class="text-sm text-gray-500">
						<a href={routes.auth.login.index.href()} class="text-blue-500 underline">
							Back to login
						</a>
					</p>
				</form>
			</main>
		)
	}
}
