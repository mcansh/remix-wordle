import { expect } from "remix/assert"
import { beforeEach, describe, it } from "remix/test"

import { router } from "#app/router.ts"
import { routes } from "#app/routes.ts"
import { assertContains, assertNotContains, login, requestWithSession } from "#test/helpers.ts"
import { gameDb, resetDbMocks } from "#test/mocks/db.ts"

const ANSWER = "crane"

describe("history game ownership", () => {
	beforeEach(() => {
		resetDbMocks()
	})

	it("returns 404 when a logged-in user opens another user's game", async () => {
		let game = await gameDb.create({
			data: { userId: "user-test", word: ANSWER, status: "WON" },
		})
		let sessionId = await login(router, "customer@example.com", "password123")
		let url = new URL(routes.history.game.href({ id: game.id }), "https://wordle.mcan.sh")

		let response = await router.fetch(requestWithSession(url.toString(), sessionId))
		let html = await response.text()

		expect(response.status).toBe(404)
		assertContains(html, "Game Not Found")
		assertNotContains(html, ANSWER)
	})

	it("returns at most one history page and orders by day", async () => {
		for (let [index, word] of ["apple", "baker", "crane"].entries()) {
			await gameDb.create({
				data: {
					userId: "user-test",
					word,
					status: "WON",
					day: new Date(Date.UTC(2026, 4, index + 1)),
				},
			})
		}
		let sessionId = await login(router, "testuser@example.com", "mytestaccountpassword")
		let response = await router.fetch(
			requestWithSession("https://wordle.mcan.sh/history", sessionId),
		)
		let html = await response.text()
		expect(response.status).toBe(200)
		expect(html.indexOf("crane")).toBeLessThan(html.indexOf("apple"))
	})

	it("shows the game when it belongs to the logged-in user", async () => {
		let game = await gameDb.create({
			data: { userId: "user-test", word: ANSWER, status: "WON" },
		})
		let sessionId = await login(router, "testuser@example.com", "mytestaccountpassword")
		let url = new URL(routes.history.game.href({ id: game.id }), "https://wordle.mcan.sh")

		let response = await router.fetch(requestWithSession(url.toString(), sessionId))
		let html = await response.text()

		expect(response.status).toBe(200)
		assertContains(html, ANSWER)
		assertContains(html, "Guesses for this win were not recorded.")
		assertNotContains(html, "Game Not Found")
	})

	it("lists a win with no recorded guesses without treating it as a zero-guess score", async () => {
		await gameDb.create({
			data: {
				userId: "user-test",
				word: ANSWER,
				status: "WON",
				day: new Date("2026-05-01T00:00:00.000Z"),
			},
		})
		let sessionId = await login(router, "testuser@example.com", "mytestaccountpassword")
		let response = await router.fetch(
			requestWithSession("https://wordle.mcan.sh/history", sessionId),
		)
		let html = await response.text()

		expect(response.status).toBe(200)
		assertContains(html, "none recorded")
		assertContains(html, "WON")
	})
})
