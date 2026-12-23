import type { Handle } from "remix/component"

import { routes } from "#app/routes.ts"

export function ResetPasswordConfirmed(_handle: Handle) {
	return () => (
		<main class="h-dvh">
			<div class="mx-auto flex h-full w-full max-w-md flex-col items-center justify-center space-y-6 px-8">
				<p class="w-full text-center text-gray-700">
					Password reset successfully. You can now log in with your new password.
				</p>
				<p class="text-sm text-gray-500">
					<a href={routes.auth.login.index.href()} class="text-blue-500 underline">
						Log in
					</a>
				</p>
			</div>
		</main>
	)
}
