import { expect } from "remix/assert"
import { beforeEach, describe, it } from "remix/test"

import { ROBOTS_INDEX, ROBOTS_NOINDEX } from "#app/constants.ts"
import { router } from "#app/router.ts"
import {
	assertContains,
	assertNotContains,
	getSessionCookie,
	login,
	requestWithSession,
} from "#test/helpers.ts"
import { resetDbMocks } from "#test/mocks/db.ts"

function logoutFormCount(html: string) {
	let formTags = html.match(/<form\b[^>]*>/g) ?? []
	return formTags.filter((tag) => tag.includes(`method="POST"`) && tag.includes(`action="/logout"`))
		.length
}

describe("auth handlers", () => {
	describe("GET /login", () => {
		it("renders the login page", async () => {
			let response = await router.fetch("https://wordle.mcan.sh/login")
			expect(response.status).toBe(200)
			let html = await response.text()
			assertContains(html, `<h1 class="w-full text-2xl font-semibold text-gray-900">Login</h1>`)
			assertContains(html, "Email address")
			assertContains(html, "Forgot password?")
			assertContains(html, "/forgot-password")
		})
	})

	describe("POST /login", () => {
		it("redirects to home on valid credentials", async () => {
			let response = await router.fetch("https://wordle.mcan.sh/login", {
				method: "POST",
				body: new URLSearchParams({
					email: "testuser@example.com",
					password: "mytestaccountpassword",
				}),
				redirect: "manual",
			})

			expect(response.status).toBe(302)
			expect(response.headers.get("Location")).toBe("/")
			let sessionCookie = getSessionCookie(response)
			expect(sessionCookie).toBeTruthy()
		})

		it("redirects back to login on invalid credentials", async () => {
			let response = await router.fetch("https://wordle.mcan.sh/login", {
				method: "POST",
				body: new URLSearchParams({
					email: "wrong@example.com",
					password: "wrongpassword",
				}),
				redirect: "manual",
			})

			expect(response.status).toBe(302)
			let location = response.headers.get("Location")
			expect(location).toBeTruthy()
			expect(location!.startsWith("/login")).toBe(true)
		})

		it("shows error message after failed login", async () => {
			let response = await router.fetch("https://wordle.mcan.sh/login", {
				method: "POST",
				body: new URLSearchParams({
					email: "wrong@example.com",
					password: "wrongpassword",
				}),
				redirect: "manual",
			})

			let cookieValue = getSessionCookie(response)
			expect(cookieValue).toBeTruthy()
			let location = response.headers.get("Location")!

			let followUp = await router.fetch(
				requestWithSession("https://wordle.mcan.sh" + location, cookieValue!),
			)

			let html = await followUp.text()
			assertContains(html, "Invalid email or password")
		})

		it("redirects to returnTo destination on successful login", async () => {
			let response = await router.fetch(
				"https://wordle.mcan.sh/login?returnTo=" + encodeURIComponent("/history"),
				{
					method: "POST",
					body: new URLSearchParams({
						email: "testuser@example.com",
						password: "mytestaccountpassword",
					}),
					redirect: "manual",
				},
			)

			expect(response.status).toBe(302)
			expect(response.headers.get("Location")).toBe("/history")
		})

		it("preserves a safe returnTo param on failed login", async () => {
			let response = await router.fetch(
				"https://wordle.mcan.sh/login?returnTo=" + encodeURIComponent("/history"),
				{
					method: "POST",
					body: new URLSearchParams({
						email: "wrong@example.com",
						password: "wrongpassword",
					}),
					redirect: "manual",
				},
			)

			expect(response.status).toBe(302)
			let location = response.headers.get("Location")!
			expect(location).toContain("returnTo=")
			expect(location).toContain(encodeURIComponent("/history"))
		})

		it("does not redirect to an unsafe open-redirect returnTo on success", async () => {
			let response = await router.fetch(
				"https://wordle.mcan.sh/login?returnTo=" + encodeURIComponent("//evil.com"),
				{
					method: "POST",
					body: new URLSearchParams({
						email: "testuser@example.com",
						password: "mytestaccountpassword",
					}),
					redirect: "manual",
				},
			)

			expect(response.status).toBe(302)
			expect(response.headers.get("Location")).toBe("/")
		})
	})

	describe("GET /register", () => {
		it("renders the register page", async () => {
			let response = await router.fetch("https://wordle.mcan.sh/register")
			expect(response.status).toBe(200)
			let html = await response.text()
			assertContains(html, `<h1 class="w-full text-2xl font-semibold text-gray-900">Register</h1>`)
			assertContains(html, "Email address")
		})
	})

	describe("POST /register", () => {
		it("redirects to home after successful registration", async () => {
			let response = await router.fetch("https://wordle.mcan.sh/register", {
				method: "POST",
				body: new URLSearchParams({
					email: "newuser@example.com",
					username: "newuser",
					password: "supersecretpassword",
				}),
				redirect: "manual",
			})

			expect(response.status).toBe(302)
			expect(response.headers.get("Location")).toBe("/")
		})

		it("redirects back to register when email already exists", async () => {
			let response = await router.fetch("https://wordle.mcan.sh/register", {
				method: "POST",
				body: new URLSearchParams({
					email: "testuser@example.com",
					username: "testuser",
					password: "supersecretpassword",
				}),
				redirect: "manual",
			})

			expect(response.status).toBe(302)
			let location = response.headers.get("Location")!
			expect(location.startsWith("/register")).toBe(true)
		})

		it("shows error when attempting to register with an existing email", async () => {
			let firstResponse = await router.fetch("https://wordle.mcan.sh/register", {
				method: "POST",
				body: new URLSearchParams({
					email: "testuser@example.com",
					username: "testuser",
					password: "supersecretpassword",
				}),
				redirect: "manual",
			})

			let sessionCookie = getSessionCookie(firstResponse)!
			let location = firstResponse.headers.get("Location")!

			let followUp = await router.fetch(
				requestWithSession("https://wordle.mcan.sh" + location, sessionCookie),
			)

			let html = await followUp.text()
			assertContains(html, "already exists")
		})
	})

	describe("GET /logout", () => {
		it("renders a logout form that posts to itself for logged-out visitors", async () => {
			let response = await router.fetch("https://wordle.mcan.sh/logout")
			expect(response.status).toBe(200)
			let html = await response.text()
			assertContains(html, `<h1 class="w-full text-2xl font-semibold text-gray-900">Logout</h1>`)
			assertContains(html, `method="POST"`)
			assertContains(html, `action="/logout"`)
			assertContains(html, "Log out")
		})

		it("sends private, noindex headers like the login page", async () => {
			let response = await router.fetch("https://wordle.mcan.sh/logout")
			expect(response.headers.get("Cache-Control")).toBe("private")
			expect(response.headers.get("X-Robots-Tag")).toBe(ROBOTS_NOINDEX)

			let html = await response.text()
			assertContains(html, `<title>Logout - Remix Wordle</title>`)
			assertContains(html, `name="robots"`)
			assertContains(html, ROBOTS_NOINDEX)
			assertNotContains(html, ROBOTS_INDEX)
		})

		it("does not log out an authenticated visitor", async () => {
			let loginResponse = await router.fetch("https://wordle.mcan.sh/login", {
				method: "POST",
				body: new URLSearchParams({
					email: "testuser@example.com",
					password: "mytestaccountpassword",
				}),
				redirect: "manual",
			})
			let sessionCookie = getSessionCookie(loginResponse)!

			let logoutPage = await router.fetch(
				requestWithSession("https://wordle.mcan.sh/logout", sessionCookie),
			)
			expect(logoutPage.status).toBe(200)
			let logoutHtml = await logoutPage.text()
			assertContains(logoutHtml, `action="/logout"`)

			let home = await router.fetch(
				requestWithSession(
					"https://wordle.mcan.sh/",
					getSessionCookie(logoutPage) ?? sessionCookie,
				),
			)
			let homeHtml = await home.text()
			assertContains(homeHtml, "Submit Guess")
			assertNotContains(homeHtml, "How to play")
		})
	})

	describe("POST /logout", () => {
		it("redirects to home after logout", async () => {
			let response = await router.fetch("https://wordle.mcan.sh/logout", {
				method: "POST",
				redirect: "manual",
			})

			expect(response.status).toBe(302)
			expect(response.headers.get("Location")).toBe("/")
		})

		it("does not destroy the session cookie on logout (only unsets auth)", async () => {
			let loginResponse = await router.fetch("https://wordle.mcan.sh/login", {
				method: "POST",
				body: new URLSearchParams({
					email: "testuser@example.com",
					password: "mytestaccountpassword",
				}),
				redirect: "manual",
			})
			let sessionCookie = getSessionCookie(loginResponse)!

			let logoutResponse = await router.fetch("https://wordle.mcan.sh/logout", {
				method: "POST",
				headers: { Cookie: `session=${sessionCookie}` },
				redirect: "manual",
			})

			expect(logoutResponse.status).toBe(302)
			let updatedCookie = getSessionCookie(logoutResponse)
			expect(updatedCookie).not.toBeNull()
		})

		it("logs the user out so home shows the landing page", async () => {
			let loginResponse = await router.fetch("https://wordle.mcan.sh/login", {
				method: "POST",
				body: new URLSearchParams({
					email: "testuser@example.com",
					password: "mytestaccountpassword",
				}),
				redirect: "manual",
			})
			let sessionCookie = getSessionCookie(loginResponse)!

			let logoutResponse = await router.fetch(
				requestWithSession("https://wordle.mcan.sh/logout", sessionCookie, {
					method: "POST",
					redirect: "manual",
				}),
			)
			expect(logoutResponse.status).toBe(302)
			expect(logoutResponse.headers.get("Location")).toBe("/")

			let home = await router.fetch(
				requestWithSession(
					"https://wordle.mcan.sh/",
					getSessionCookie(logoutResponse) ?? sessionCookie,
				),
			)
			let homeHtml = await home.text()
			assertContains(homeHtml, "How to play")
			assertNotContains(homeHtml, "Submit Guess")
		})
	})

	describe("header log out form", () => {
		beforeEach(() => {
			resetDbMocks()
		})

		for (let path of ["/", "/stats", "/history"]) {
			it(`renders a log out form on ${path} for a logged-in player`, async () => {
				let sessionCookie = await login(router, "testuser@example.com", "mytestaccountpassword")
				let response = await router.fetch(
					requestWithSession(`https://wordle.mcan.sh${path}`, sessionCookie),
				)
				expect(response.status).toBe(200)
				let html = await response.text()
				expect(logoutFormCount(html)).toBe(1)
				assertContains(html, ">Log out</button>")
			})
		}

		it("renders a log out form on a missing history game for a logged-in player", async () => {
			let sessionCookie = await login(router, "testuser@example.com", "mytestaccountpassword")
			let response = await router.fetch(
				requestWithSession("https://wordle.mcan.sh/history/missing", sessionCookie),
			)
			expect(response.status).toBe(404)
			let html = await response.text()
			expect(logoutFormCount(html)).toBe(1)
			assertContains(html, ">Log out</button>")
		})

		for (let path of ["/", "/login", "/register"]) {
			it(`does not render a log out form on ${path} for a logged-out visitor`, async () => {
				let response = await router.fetch(`https://wordle.mcan.sh${path}`)
				expect(response.status).toBe(200)
				assertNotContains(await response.text(), `action="/logout"`)
			})
		}

		it("keeps exactly one log out form on GET /logout for a logged-in player", async () => {
			let sessionCookie = await login(router, "testuser@example.com", "mytestaccountpassword")
			let response = await router.fetch(
				requestWithSession("https://wordle.mcan.sh/logout", sessionCookie),
			)
			expect(response.status).toBe(200)
			expect(logoutFormCount(await response.text())).toBe(1)
		})

		it("logs the player out when the header form on home is submitted", async () => {
			let sessionCookie = await login(router, "testuser@example.com", "mytestaccountpassword")
			let home = await router.fetch(requestWithSession("https://wordle.mcan.sh/", sessionCookie))
			expect(logoutFormCount(await home.text())).toBe(1)

			let logoutResponse = await router.fetch(
				requestWithSession("https://wordle.mcan.sh/logout", sessionCookie, {
					method: "POST",
					body: new URLSearchParams(),
					redirect: "manual",
				}),
			)
			expect(logoutResponse.status).toBe(302)
			expect(logoutResponse.headers.get("Location")).toBe("/")

			let landing = await router.fetch(
				requestWithSession(
					"https://wordle.mcan.sh/",
					getSessionCookie(logoutResponse) ?? sessionCookie,
				),
			)
			let landingHtml = await landing.text()
			assertContains(landingHtml, "How to play")
			assertNotContains(landingHtml, "Submit Guess")
			expect(logoutFormCount(landingHtml)).toBe(0)
		})
	})

	describe("error flash messages are cleared after display", () => {
		it("does not show error on second visit after login failure", async () => {
			let loginResponse = await router.fetch("https://wordle.mcan.sh/login", {
				method: "POST",
				body: new URLSearchParams({
					email: "wrong@example.com",
					password: "wrongpassword",
				}),
				redirect: "manual",
			})

			let sessionCookie = getSessionCookie(loginResponse)!
			let location = loginResponse.headers.get("Location")!

			let firstVisit = await router.fetch(
				requestWithSession("https://wordle.mcan.sh" + location, sessionCookie),
			)
			let firstSessionCookie = getSessionCookie(firstVisit) || sessionCookie
			let firstHtml = await firstVisit.text()
			assertContains(firstHtml, "Invalid email or password")

			let secondVisit = await router.fetch(
				requestWithSession("https://wordle.mcan.sh" + location, firstSessionCookie),
			)
			let secondHtml = await secondVisit.text()
			assertNotContains(secondHtml, "Invalid email or password")
		})
	})
})
