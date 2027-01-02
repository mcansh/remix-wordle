import bcrypt from "bcryptjs"
import { createCredentialsAuthProvider } from "remix/auth"
import * as s from "remix/data-schema"
import * as f from "remix/data-schema/form-data"
import { getContext } from "remix/middleware/async-context"
import {
	auth,
	createSessionAuthScheme,
	requireAuth as requireAuthenticated,
} from "remix/middleware/auth"
import { redirect } from "remix/response/redirect"

import { routes } from "#app/routes.ts"
import { normalizeEmail, parseAuthSession } from "#app/utils/auth-session.ts"
import type { AuthIdentity, AuthSession } from "#app/utils/auth-session.ts"
import { db } from "#app/utils/db.ts"

const loginSchema = f.object({
	email: f.field(s.defaulted(s.string(), "")),
	password: f.field(s.defaulted(s.string(), "")),
})

export function loadAuth() {
	return auth({
		schemes: [
			createSessionAuthScheme<AuthIdentity, AuthSession>({
				read(session) {
					let authSession = parseAuthSession(session.get("auth"))
					return authSession.isOk() ? authSession.value : null
				},
				async verify(value) {
					let user = await db.user.findFirst({
						where: { id: value.userId },
						omit: { password: true },
					})

					if (user == null) {
						return null
					}

					return { user }
				},
			}),
		],
	})
}

export const passwordProvider = createCredentialsAuthProvider({
	parse() {
		let result = s.parse(loginSchema, getContext().formData)

		return {
			email: normalizeEmail(result.email),
			password: result.password,
		}
	},
	async verify(input) {
		let user = await db.user.findFirst({ where: { email: normalizeEmail(input.email) } })

		if (user == null) {
			return null
		}

		if (typeof user.password === "string" && user.password !== "") {
			let verified = await bcrypt.compare(input.password, user.password)
			return verified ? user : null
		}

		return null
	},
})

export const requireAuth = requireAuthenticated<AuthIdentity>({
	onFailure(context) {
		return redirect(loginRedirect(context.url))
	},
})

export function loginRedirect(url: URL): string {
	let returnTo = getSafeReturnTo(url.pathname + url.search)
	return routes.auth.login.index.href(
		undefined,
		returnTo == null ? undefined : { searchParams: { returnTo } },
	)
}

export function getPostAuthRedirect(url: URL, fallback = routes.home.index.href()): string {
	return getSafeReturnTo(url.searchParams.get("returnTo")) ?? fallback
}

export function getReturnToQuery(url: URL): { returnTo?: string } {
	let returnTo = getSafeReturnTo(url.searchParams.get("returnTo"))
	return returnTo ? { returnTo } : {}
}

function getSafeReturnTo(returnTo: string | null): string | undefined {
	if (returnTo == null || returnTo === "") {
		return undefined
	}

	let isSafePath = returnTo.startsWith("/") && returnTo.startsWith("//") === false
	return isSafePath ? returnTo : undefined
}
