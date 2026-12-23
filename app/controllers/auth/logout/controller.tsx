import { redirect } from "remix/response/redirect"
import type { Controller } from "remix/router"

import { Document } from "#app/components/document.tsx"
import { routes } from "#app/routes.ts"
import { render } from "#app/utils/render.ts"

export const logoutController = {
	actions: {
		index(context) {
			return render(
				<Document url={context.url} head={<title>Logout - Remix Wordle</title>}>
					<main class="h-dvh">
						<form
							method="POST"
							action={routes.auth.logout.action.href()}
							class="mx-auto flex h-full w-full max-w-md flex-col items-center justify-center space-y-6 px-8"
						>
							<h1 class="w-full text-2xl font-semibold text-gray-900">Logout</h1>
							<button
								type="submit"
								class="w-full rounded bg-blue-500 px-4 py-2 text-white hover:bg-blue-600 focus:bg-blue-400"
							>
								Log out
							</button>
						</form>
					</main>
				</Document>,
			)
		},

		action(context) {
			let session = context.session
			session.destroy()
			return redirect(routes.home.index.href())
		},
	},
} satisfies Controller<typeof routes.auth.logout>
