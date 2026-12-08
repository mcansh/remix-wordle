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

	it("returns to stats after a signed-out visitor logs in", async () => {
		let response = await router.fetch("https://wordle.mcan.sh/stats", { redirect: "manual" })

		expect(response.status).toBe(302)
		let location = response.headers.get("Location")
		expect(location).toContain("/login")
		expect(location).toContain(`returnTo=${encodeURIComponent("/stats")}`)

		let loginResponse = await router.fetch(new URL(location!, "https://wordle.mcan.sh"), {
			method: "POST",
			body: new URLSearchParams({
				email: "testuser@example.com",
				password: "mytestaccountpassword",
			}),
			redirect: "manual",
		})

		expect(loginResponse.status).toBe(302)
		expect(loginResponse.headers.get("Location")).toBe("/stats")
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
		assertContains(html, "Win rate")
		assertContains(html, "Current streak")
		assertContains(html, "Max streak")
		assertContains(html, "Guess distribution")
		assertContains(html, "You win")
		assertContains(html, "100%")
		assertContains(html, "most often on guess")
		assertContains(html, ">1<")
		assertContains(html, 'data-guess="1" data-heat="3" data-highlight="true"')
		assertContains(html, 'aria-label="1 guess, 1 win, latest win"')
		assertContains(html, "Play")
		assertContains(html, "Game history")
		assertContains(html, "Fewer")
		assertContains(html, "Latest win")
		assertNotContains(html, "Win %")
		assertNotContains(html, 'role="meter"')
		assertNotContains(html, "<meter")
		assertNotContains(html, "How to play")
	})

	it("describes a new player and a player with no wins", async () => {
		let sessionCookie = await loginAsTestUser()
		let fresh = await router.fetch(
			requestWithSession("https://wordle.mcan.sh/stats", sessionCookie),
		)
		let freshHtml = await fresh.text()
		assertContains(freshHtml, "You have not played a game yet.")
		assertNotContains(freshHtml, "most often")
		assertNotContains(freshHtml, 'data-highlight="true"')

		await gameDb.create({
			data: {
				userId: "user-test",
				word: "apple",
				status: "COMPLETE",
				guesses: [
					{ guess: "crane" },
					{ guess: "slate" },
					{ guess: "proud" },
					{ guess: "baker" },
					{ guess: "other" },
					{ guess: "wordy" },
				],
			},
		})

		let response = await router.fetch(
			requestWithSession("https://wordle.mcan.sh/stats", sessionCookie),
		)
		let html = await response.text()
		assertContains(html, "You win")
		assertContains(html, "0%")
		assertNotContains(html, "most often")
		assertContains(html, 'aria-label="1 guess, 0 wins"')
		assertContains(html, 'data-heat="0"')
	})

	it("names every guess tied for the most wins", async () => {
		let yesterday = new Date()
		yesterday.setDate(yesterday.getDate() - 1)
		yesterday.setHours(12, 0, 0, 0)
		for (let word of ["apple", "baker"]) {
			await gameDb.create({
				data: {
					userId: "user-test",
					word,
					status: "WON",
					createdAt: yesterday,
					guesses: [{ guess: "crane" }, { guess: word }],
				},
			})
		}
		for (let word of ["crane", "slate"]) {
			await gameDb.create({
				data: {
					userId: "user-test",
					word,
					status: "WON",
					createdAt: yesterday,
					guesses: [
						{ guess: "apple" },
						{ guess: "baker" },
						{ guess: "other" },
						{ guess: "proud" },
						{ guess: word },
					],
				},
			})
		}

		let sessionCookie = await loginAsTestUser()
		let response = await router.fetch(
			requestWithSession("https://wordle.mcan.sh/stats", sessionCookie),
		)
		let html = await response.text()
		assertContains(html, "most often on guesses")
		assertContains(html, ">2</b> and <b")
		assertContains(html, ">5<")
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
		assertContains(html, 'data-guess="2" data-heat="3" data-highlight="true"')
		assertContains(html, 'aria-label="2 guesses, 1 win, latest win"')
		assertContains(html, "Latest win")
		assertContains(html, "The word was")
		assertContains(html, "apple")
	})
})
