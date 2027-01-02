import * as s from "remix/data-schema"
import { redirect } from "remix/response/redirect"
import type { Controller } from "remix/router"

import { Document } from "#app/components/document.tsx"
import { flashRegisterError } from "#app/controllers/auth/flash.ts"
import { Prisma } from "#app/generated/prisma/client.ts"
import { createUser, getUserByEmail, getUserByUsername, joinSchema } from "#app/models/user.ts"
import { routes } from "#app/routes.ts"

export const registerController = {
	actions: {
		index(context) {
			let session = context.session
			let error = session.get("error")

			return context.render(
				<Document url={context.url} head={<title>Register - Remix Wordle</title>}>
					<main class="h-dvh">
						<form
							method="POST"
							action={routes.auth.register.action.href()}
							class="mx-auto flex h-full w-full max-w-md flex-col items-center justify-center space-y-6 px-8"
						>
							<h1 class="w-full text-2xl font-semibold text-gray-900">Register</h1>
							{error && typeof error === "string" ? (
								<div class="w-full text-center text-red-500">{error}</div>
							) : null}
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

							<div class="w-full">
								<label class="block text-sm font-medium text-gray-700" for="username">
									Username
								</label>
								<input
									type="text"
									id="username"
									name="username"
									required
									autoComplete="username"
									class="mt-1 w-full rounded border border-gray-500 px-2 py-1 text-lg"
								/>
							</div>

							<div class="w-full">
								<label class="block text-sm font-medium text-gray-700" for="password">
									Password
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

							<button
								type="submit"
								class="w-full rounded bg-blue-500 px-4 py-2 text-white hover:bg-blue-600 focus:bg-blue-400"
							>
								Join now
							</button>

							<p class="text-sm text-gray-500">
								Already have an account?{" "}
								<a href={routes.auth.login.index.href()} class="text-blue-500 underline">
									Login here
								</a>
							</p>
						</form>
					</main>
				</Document>,
			)
		},

		async action(context) {
			let formData = context.formData
			let parsed = s.parseSafe(joinSchema, formData)
			if (!parsed.success) {
				return flashRegisterError(context.session, "Enter a valid email, username, and password.")
			}
			let result = parsed.value

			if (await getUserByEmail(result.email)) {
				return flashRegisterError(context.session, "An account with this email already exists.")
			}

			if (await getUserByUsername(result.username)) {
				return flashRegisterError(context.session, "An account with this username already exists.")
			}

			let user
			try {
				user = await createUser({
					email: result.email,
					username: result.username,
					password: result.password,
				})
			} catch (error) {
				if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
					return flashRegisterError(
						context.session,
						"An account with this email or username already exists.",
					)
				}
				throw error
			}

			let session = context.session
			session.set("auth", { userId: user.id })
			return redirect(routes.home.index.href())
		},
	},
} satisfies Controller<typeof routes.auth.register>
