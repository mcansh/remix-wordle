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
		assertContains(html, '<span class="sr-only">1 guess, 1 win. Latest win</span>')
		assertContains(html, "Play")
		assertContains(html, "Game history")
		assertContains(html, "Fewer")
		assertContains(html, ">Latest win</span>")
		assertNotContains(html, "Win %")
		assertNotContains(html, 'role="meter"')
		assertNotContains(html, "<meter")
		assertNotContains(html, "How to play")
	})

	it("shows stats for a win whose guesses were not recorded", async () => {
		await gameDb.create({
			data: {
				userId: "user-test",
				word: "apple",
				status: "WON",
				day: new Date("2026-05-01T00:00:00.000Z"),
			},
		})
		let sessionCookie = await loginAsTestUser()
		let response = await router.fetch(
			requestWithSession("https://wordle.mcan.sh/stats", sessionCookie),
		)
		let html = await response.text()

		expect(response.status).toBe(200)
		assertContains(html, "You win")
		assertContains(html, "100%")
		assertNotContains(html, "most often")
		assertNotContains(html, 'data-highlight="true"')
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
		assertContains(html, '<span class="sr-only">1 guess, 0 wins</span>')
		assertContains(html, 'data-heat="0"')
	})

	it("names every guess tied for the most wins", async () => {
		let daysAgo = (days: number) => {
			let date = new Date()
			date.setDate(date.getDate() - days)
			date.setHours(12, 0, 0, 0)
			return date
		}
		let twoGuessDays = [4, 3]
		for (let [index, word] of ["apple", "baker"].entries()) {
			await gameDb.create({
				data: {
					userId: "user-test",
					word,
					status: "WON",
					createdAt: daysAgo(twoGuessDays[index] ?? 4),
					guesses: [{ guess: "crane" }, { guess: word }],
				},
			})
		}
		let fiveGuessDays = [2, 1]
		for (let [index, word] of ["crane", "slate"].entries()) {
			await gameDb.create({
				data: {
					userId: "user-test",
					word,
					status: "WON",
					createdAt: daysAgo(fiveGuessDays[index] ?? 2),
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
		await gameDb.create({
			data: { userId: "user-test", word: "wordy", status: "WON", guesses: [] },
		})

		let sessionCookie = await loginAsTestUser()
		let response = await router.fetch(
			requestWithSession("https://wordle.mcan.sh/stats", sessionCookie),
		)
		let html = await response.text()
		assertContains(html, "most often on guesses")
		assertContains(html, ">2</b> and <b")
		assertContains(html, ">5</b> among the wins shown below.")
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
		assertContains(html, '<span class="sr-only">2 guesses, 1 win. This game</span>')
		assertContains(html, ">This game</span>")
		assertContains(html, "The word was")
		assertContains(html, "apple")
	})

	it("distinguishes a selected historical win from the latest win", async () => {
		let yesterday = new Date()
		yesterday.setDate(yesterday.getDate() - 1)
		let olderGame = await gameDb.create({
			data: {
				userId: "user-test",
				word: "apple",
				status: "WON",
				createdAt: yesterday,
				guesses: [{ guess: "crane" }, { guess: "apple" }],
			},
		})
		await gameDb.create({
			data: {
				userId: "user-test",
				word: "slate",
				status: "WON",
				guesses: [{ guess: "crane" }, { guess: "apple" }, { guess: "slate" }],
			},
		})

		let sessionCookie = await loginAsTestUser()
		let origin = "https://wordle.mcan.sh"
		let olderGameUrl = new URL(routes.history.game.href({ id: olderGame.id }), origin)
		let history = await router.fetch(requestWithSession(olderGameUrl.toString(), sessionCookie))
		let historyHtml = await history.text()
		assertContains(historyHtml, '<span class="sr-only">2 guesses, 1 win. This game</span>')
		assertContains(historyHtml, ">This game</span>")
		assertNotContains(historyHtml, "Latest win")

		let stats = await router.fetch(
			requestWithSession(new URL(routes.stats.href(), origin).href, sessionCookie),
		)
		let statsHtml = await stats.text()
		assertContains(statsHtml, '<span class="sr-only">3 guesses, 1 win. Latest win</span>')
		assertContains(statsHtml, ">Latest win</span>")
	})
})
