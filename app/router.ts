import { asyncContext } from "remix/middleware/async-context"
import { compression } from "remix/middleware/compression"
import { csp } from "remix/middleware/csp"
import { formData } from "remix/middleware/form-data"
import { logger } from "remix/middleware/logger"
import { methodOverride } from "remix/middleware/method-override"
import { render } from "remix/middleware/render"
import { session } from "remix/middleware/session"
import { staticFiles } from "remix/middleware/static"
import type { RouterContext } from "remix/router"
import { createRouter } from "remix/router"

import { assets } from "./assets.ts"
import { forgotPasswordController } from "./controllers/auth/forgot-password/controller.tsx"
import { loginController } from "./controllers/auth/login/controller.tsx"
import { logoutController } from "./controllers/auth/logout/controller.tsx"
import { registerController } from "./controllers/auth/register/controller.tsx"
import { resetPasswordController } from "./controllers/auth/reset-password/controller.tsx"
import { health } from "./controllers/health.tsx"
import { history } from "./controllers/history/controller.tsx"
import { home } from "./controllers/home/controller.tsx"
import { robots } from "./controllers/robots.ts"
import { sitemap } from "./controllers/sitemap.ts"
import { stats } from "./controllers/stats.tsx"
import { loadAuth } from "./middleware/auth.ts"
import { loadEmail } from "./middleware/email.ts"
import { htmlHeaders } from "./middleware/html-headers.ts"
import { securityHeaders } from "./middleware/security.ts"
import { routes } from "./routes.ts"
import { redactResetToken } from "./utils/redact-reset-token.ts"
import { sessionCookie, sessionStorage } from "./utils/session.ts"

export const router = createRouter({
	middleware: [
		logger({
			log(message) {
				console.log(redactResetToken(message))
			},
		}),
		compression(),
		staticFiles("./dist/client/assets", {
			cacheControl: "public, max-age=31536000, immutable",
		}),
		staticFiles("./dist/client", {
			cacheControl: "public, max-age=3600",
		}),
		formData(),
		methodOverride(),
		session(sessionCookie, sessionStorage),
		asyncContext(),
		csp({
			policy({ nonce }) {
				return {
					defaultSrc: ["'none'"],
					scriptSrc: ["'self'", `'nonce-${nonce}'`],
					connectSrc: ["'self'", ...(import.meta.env?.DEV ? ["ws"] : [])],
					styleSrc: ["'self'", ...(import.meta.env?.DEV ? ["'unsafe-inline'"] : [])],
					imgSrc: ["'self'", "https://cdn.usefathom.com"],
				}
			},
		}),
		render({ assets, onError: console.error }),
		securityHeaders({
			"X-Content-Type-Options": "nosniff",
			"X-DNS-Prefetch-Control": "on",
			"X-Frame-Options": "DENY",
			"X-XSS-Protection": "1; mode=block",
			"Strict-Transport-Security": true,
			"Referrer-Policy": "strict-origin-when-cross-origin",
		}),
		htmlHeaders(),
		loadAuth(),
		loadEmail(),
	],
})

export type AppContext = RouterContext<typeof router>

declare module "remix" {
	interface RouterTypes {
		context: AppContext
	}
}

router.map(routes.home, home)
router.map(routes.history, history)
router.map(routes.auth.login, loginController)
router.map(routes.auth.logout, logoutController)
router.map(routes.auth.register, registerController)
router.map(routes.auth.forgotPassword, forgotPasswordController)
router.map(routes.auth.resetPassword, resetPasswordController)
router.map(routes.health, health)
router.map(routes.robots, robots)
router.map(routes.sitemap, sitemap)
router.map(routes.stats, stats)
