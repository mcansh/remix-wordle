import { readFileSync } from "node:fs"

import { expect } from "remix/assert"
import { beforeEach, describe, it } from "remix/test"

import { router } from "#app/router.ts"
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

async function submitGuess(sessionCookie: string, letters: Array<string>) {
	let formData = new FormData()
	for (let letter of letters) {
		formData.append("letter", letter)
	}

	let guessResponse = await router.fetch(
		requestWithSession("https://wordle.mcan.sh/", sessionCookie, {
			method: "POST",
			body: formData,
			redirect: "manual",
		}),
	)
	expect(guessResponse.status).toBe(302)

	let response = await router.fetch(requestWithSession("https://wordle.mcan.sh/", sessionCookie))
	expect(response.status).toBe(200)
	return response.text()
}

describe("rejected guess feedback", () => {
	beforeEach(() => {
		resetDbMocks()
	})

	it("keeps a guess that is not a word and shakes the current row", async () => {
		let sessionCookie = await loginAsTestUser()
		let html = await submitGuess(sessionCookie, ["z", "z", "z", "z", "z"])

		assertContains(html, "ZZZZZ is not a valid word")
		assertContains(html, "guess-row-shake")
		expect(html.match(/value="z"/g)?.length ?? 0).toBe(5)
	})

	it("keeps a guess that is the wrong length", async () => {
		let sessionCookie = await loginAsTestUser()
		let html = await submitGuess(sessionCookie, ["a", "b", "c"])

		assertContains(html, "Invalid input")
		assertContains(html, "guess-row-shake")
		assertContains(html, 'value="a"')
		assertContains(html, 'value="b"')
		assertContains(html, 'value="c"')
	})

	it("does not shake or keep an error after an accepted guess", async () => {
		await gameDb.create({
			data: { userId: "user-test", word: "other", status: "IN_PROGRESS" },
		})
		let sessionCookie = await loginAsTestUser()
		let html = await submitGuess(sessionCookie, ["a", "p", "p", "l", "e"])

		assertNotContains(html, "guess-row-shake")
		assertNotContains(html, "not a valid word")
		assertNotContains(html, "Invalid input")
		assertContains(html, 'value="a"')
	})

	it("does not animate the row when the user prefers reduced motion", () => {
		let css = readFileSync(new URL("../../app.css", import.meta.url), "utf8")

		expect(css).toContain(".guess-row-shake")
		expect(css).toContain("@media (prefers-reduced-motion: reduce)")
		expect(css).toContain("animation: none")
	})
})
