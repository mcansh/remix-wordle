import { expect } from "remix/assert"
import { beforeEach, describe, it } from "remix/test"

import { router } from "#app/router.ts"
import { routes } from "#app/routes.ts"
import {
	assertContains,
	assertNotContains,
	getSessionCookie,
	requestWithSession,
} from "#test/helpers.ts"
import { gameDb, resetDbMocks } from "#test/mocks/db.ts"

async function loginAsTestUser() {
	let loginResponse = await router.fetch("https://wordle.mcan.sh/login", {
		method: "POST",
		body: new URLSearchParams({
			email: "testuser@example.com",
			password: "mytestaccountpassword",
		}),
		redirect: "manual",
	})
	let sessionCookie = getSessionCookie(loginResponse)
	if (sessionCookie == null) {
		throw new Error("Failed to get session cookie from login response")
	}
	return sessionCookie
}

describe("player stats", () => {
	beforeEach(() => {
		resetDbMocks()
	})

	it("redirects logged-out visitors to login", async () => {
		let response = await router.fetch("https://wordle.mcan.sh/stats", { redirect: "manual" })

		expect(response.status).toBe(302)
		expect(response.headers.get("Location")).toContain("/login")
	})

	it("shows played games, win percent, streaks, and the header link", async () => {
		let yesterday = new Date()
		yesterday.setDate(yesterday.getDate() - 1)
		yesterday.setHours(12, 0, 0, 0)
		await gameDb.create({
			data: {
				userId: "user-test",
				word: "apple",
				status: "WON",
				createdAt: yesterday,
				guesses: [{ guess: "apple" }],
			},
		})

		let sessionCookie = await loginAsTestUser()
		let home = await router.fetch(requestWithSession("https://wordle.mcan.sh/", sessionCookie))
		let homeHtml = await home.text()
		assertContains(homeHtml, `href="${routes.stats.href()}"`)
		assertContains(homeHtml, "Stats")

		let response = await router.fetch(
			requestWithSession("https://wordle.mcan.sh/stats", sessionCookie),
		)
		expect(response.status).toBe(200)
		let html = await response.text()
		assertContains(html, "Statistics")
		assertContains(html, "Played")
		assertContains(html, "Win %")
		assertContains(html, "Current streak")
		assertContains(html, "Max streak")
		assertContains(html, "Guess distribution")
		assertContains(html, ">1<")
		assertNotContains(html, "How to play")
	})

	it("highlights the winning guess row in the game-over modal", async () => {
		await gameDb.create({
			data: {
				userId: "user-test",
				word: "apple",
				status: "WON",
				guesses: [{ guess: "crane" }, { guess: "apple" }],
			},
		})
		let sessionCookie = await loginAsTestUser()
		let response = await router.fetch(requestWithSession("https://wordle.mcan.sh/", sessionCookie))
		let html = await response.text()

		assertContains(html, "Statistics")
		assertContains(html, 'data-guess="2"')
		assertContains(html, 'data-highlight="true"')
		assertContains(html, "The word was")
		assertContains(html, "apple")
	})
})
