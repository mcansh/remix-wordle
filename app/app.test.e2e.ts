import type { Page } from "playwright"
import { expect } from "remix/assert"
import { createTestServer } from "remix/node-fetch-server/test"
import type { TestContext } from "remix/test"
import { before, beforeEach, describe, it } from "remix/test"

import type server from "#app/entry.server.ts"
import { buildProductionServer, buildTimeoutMs } from "#test/build-production-server.ts"
import { resetDbMocks } from "#test/mocks/db.ts"

import { segmenter } from "./utils/game.ts"

type Account = {
	email: string
	username: string
	password: string
}

const FIXTURE_ACCOUNT: Account = {
	email: "testuser@example.com",
	username: "testuser",
	password: "mytestaccountpassword",
}

const LOSS_GUESSES = ["cigar", "rebut", "awake", "blush", "focal", "evade", "naval", "serve"]

function uniqueAccount(): Account {
	let id = crypto.randomUUID()
	return {
		email: `e2e-${id}@example.com`,
		username: `e2e${id.replaceAll("-", "").slice(0, 12)}`,
		password: "password1234",
	}
}

let app: typeof server

before(
	async () => {
		await buildProductionServer("e2e")
		let cwd = process.cwd()
		try {
			// The router resolves its static files relative to the server's working directory.
			process.chdir(".cache/e2e")
			let entry = new URL("../.cache/e2e/dist/ssr/index.js", import.meta.url)
			app = (await import(entry.href)).default
		} finally {
			process.chdir(cwd)
		}
	},
	{ timeout: buildTimeoutMs + 10_000 },
)

async function openApp(t: TestContext) {
	return t.serve(await createTestServer((request) => app.fetch(request)))
}

async function register(page: Page, account: Account) {
	await page.goto("/register")
	await page.getByLabel("Email address").fill(account.email)
	await page.getByLabel("Username").fill(account.username)
	await page.getByLabel("Password").fill(account.password)
	await page.getByRole("button", { name: "Join now" }).click()
	await page.getByRole("button", { name: "Submit Guess" }).waitFor()
}

async function login(page: Page, account: Account) {
	if (!new URL(page.url()).pathname.endsWith("/login")) {
		await page.goto("/login")
	}
	await page.getByLabel("Email address").fill(account.email)
	await page.getByLabel("Password").fill(account.password)
	await page.getByRole("button", { name: "Log in" }).click()
}

async function submitGuess(page: Page, guess: string) {
	let letters = Array.from(segmenter.segment(guess), ({ segment }) => segment)
	if (letters.length !== 5) {
		throw new Error(`A guess is 5 letters, received ${guess}`)
	}

	let inputs = page.locator("#current-guess").getByLabel(/^letter \d$/)
	await inputs.first().waitFor()
	await page.waitForLoadState("networkidle")
	await inputs.first().focus()
	await page.keyboard.type(guess)
	expect(await inputs.nth(4).inputValue()).toBe(letters[4])

	await Promise.all([
		page.waitForResponse(
			(response) => response.request().redirectedFrom()?.method() === "POST" && response.ok(),
		),
		page.getByRole("button", { name: "Submit Guess" }).click(),
	])
}

async function readRevealedWord(page: Page) {
	let text = await page.getByRole("heading", { name: /Your word is / }).textContent()
	let word = text
		?.replace(/^Your word is\s+/i, "")
		.trim()
		.toLowerCase()
	if (!word || word.length !== 5) {
		throw new Error(`Could not read revealed word from ${text ?? "(empty)"}`)
	}
	return word
}

async function openLogoutMenu(page: Page) {
	let trigger = page.getByRole("button", { name: "Menu", exact: true })
	let menu = page.locator("#logout-menu")
	let logOut = menu.getByRole("button", { name: "Log out" })
	await trigger.click()
	await logOut.waitFor()
	await menu.getByRole("link", { name: "Stats" }).waitFor()
	expect(await menu.evaluate((element) => element.matches(":popover-open"))).toBe(true)

	let viewport = page.viewportSize()!
	let triggerBox = (await trigger.boundingBox())!
	let menuBox = (await menu.boundingBox())!
	let gap = menuBox.y - (triggerBox.y + triggerBox.height)
	expect(gap).toBeGreaterThan(0)
	expect(gap).toBeLessThanOrEqual(12)
	expect(menuBox.x + menuBox.width).toBeCloseTo(triggerBox.x + triggerBox.width, 0)
	expect(menuBox.x).toBeGreaterThanOrEqual(0)
	expect(menuBox.x + menuBox.width).toBeLessThanOrEqual(viewport.width)
	expect(menuBox.y + menuBox.height).toBeLessThanOrEqual(viewport.height)
	return logOut
}

describe("player flows", () => {
	beforeEach(() => {
		resetDbMocks()
	})

	it("shows the logged-out landing page", async (t) => {
		let page = await openApp(t)

		await page.goto("/")

		await page.getByRole("heading", { name: "Remix Wordle", exact: true }).waitFor()
		await page.getByRole("heading", { name: "How to play" }).waitFor()
		await page.getByRole("link", { name: "Log in" }).waitFor()
		await page.getByRole("link", { name: "Sign up" }).waitFor()
		expect(await page.getByRole("button", { name: "Submit Guess" }).count()).toBe(0)
	})

	it("signs up a new player then logs in again", async (t) => {
		let page = await openApp(t)
		let account = uniqueAccount()

		await register(page, account)
		await page.getByRole("button", { name: "Submit Guess" }).waitFor()

		await page.request.post("/logout")
		await page.goto("/")
		await page.getByRole("heading", { name: "How to play" }).waitFor()

		await page.getByRole("link", { name: "Log in" }).click()
		await login(page, account)
		await page.getByRole("button", { name: "Submit Guess" }).waitFor()
	})

	it("logs in with an existing account", async (t) => {
		let page = await openApp(t)

		await login(page, FIXTURE_ACCOUNT)
		await page.getByRole("button", { name: "Submit Guess" }).waitFor()
	})

	it("logs out from the header menu below its trigger", async (t) => {
		let page = await openApp(t)
		await page.setViewportSize({ width: 1280, height: 800 })

		await page.goto("/login?returnTo=/history")
		await login(page, FIXTURE_ACCOUNT)
		await page.getByRole("heading", { name: "History" }).waitFor()
		await openLogoutMenu(page)

		await page.goto("/")
		await page.getByRole("button", { name: "Submit Guess" }).waitFor()
		let logOut = await openLogoutMenu(page)
		await logOut.click()

		await page.getByRole("heading", { name: "How to play" }).waitFor()
		await page.getByRole("link", { name: "Log in" }).waitFor()
		expect(await page.getByRole("button", { name: "Menu", exact: true }).count()).toBe(0)
	})

	it("opens stats from the header menu", async (t) => {
		let page = await openApp(t)

		await login(page, FIXTURE_ACCOUNT)
		await page.getByRole("button", { name: "Submit Guess" }).waitFor()
		await openLogoutMenu(page)
		await page.locator("#logout-menu").getByRole("link", { name: "Stats" }).click()

		await page.getByRole("heading", { name: "Statistics" }).waitFor()
		await page.getByRole("link", { name: "Play" }).waitFor()
		expect(new URL(page.url()).pathname).toBe("/stats")
	})

	it("keeps the open header menu inside a 390px viewport", async (t) => {
		let page = await openApp(t)
		await page.setViewportSize({ width: 390, height: 844 })

		await page.goto("/login?returnTo=/history")
		await login(page, FIXTURE_ACCOUNT)
		await page.getByRole("heading", { name: "History" }).waitFor()
		await openLogoutMenu(page)

		await page.goto("/")
		await page.getByRole("button", { name: "Submit Guess" }).waitFor()
		await openLogoutMenu(page)
	})

	it("plays a game through to a win", async (t) => {
		let page = await openApp(t)

		await register(page, uniqueAccount())
		await page.goto("/?cheat")
		let word = await readRevealedWord(page)
		await submitGuess(page, word)

		await page.getByRole("heading", { name: "Game Summary" }).waitFor()
		await page.getByText(`The word was ${word}`).waitFor()
	})

	it("copies a winning board with mouse and keyboard activation", async (t) => {
		let page = await openApp(t)
		await page.context().grantPermissions(["clipboard-read", "clipboard-write"])
		await register(page, uniqueAccount())
		await page.goto("/?cheat")
		await submitGuess(page, await readRevealedWord(page))
		let copy = page.getByRole("button", { name: "Copy to clipboard" }).and(page.locator(":enabled"))
		await copy.waitFor()

		for (let activation of ["click", "Enter", "Space"]) {
			await page.evaluate(() => navigator.clipboard.writeText(""))
			if (activation === "click") {
				await copy.click()
			} else {
				await copy.press(activation)
			}
			await page.getByRole("button", { name: "Copied to clipboard" }).waitFor({ timeout: 3000 })
			let text = await page.evaluate(() => navigator.clipboard.readText())
			let lines = text.split("\n").map((line) => line.trim())
			expect(lines).toEqual([
				"Remix Wordle - 1/6",
				"🟩 🟩 🟩 🟩 🟩",
				...Array(5).fill("⬜️ ⬜️ ⬜️ ⬜️ ⬜️"),
			])
			await copy.waitFor({ timeout: 5000 })
		}
	})

	it("plays a game through to a loss", async (t) => {
		let page = await openApp(t)

		await register(page, uniqueAccount())
		await page.goto("/?cheat")
		let word = await readRevealedWord(page)
		let misses = LOSS_GUESSES.filter((guess) => guess !== word).slice(0, 6)
		expect(misses.length).toBe(6)

		for (let [index, guess] of misses.entries()) {
			await submitGuess(page, guess)
			if (index < misses.length - 1) {
				await page
					.locator("input[readonly]:not([data-state=Blank])")
					.nth(index * 5)
					.waitFor()
				expect(await page.locator("#current-guess").getByLabel("letter 1").inputValue()).toBe("")
			}
		}

		await page.getByRole("heading", { name: "Game Summary" }).waitFor()
		await page.getByText(`The word was ${word}`).waitFor()
	})

	it("keeps focus and scroll position while using virtual keys", async (t) => {
		let page = await openApp(t)
		await page.setViewportSize({ width: 320, height: 568 })
		await register(page, uniqueAccount())
		let keyboard = page.getByRole("group", { name: "Virtual keyboard" })
		let inputs = page.locator("#current-guess").getByLabel(/^letter \d$/)
		let q = keyboard.getByRole("button", { name: "q", exact: true })
		let w = keyboard.getByRole("button", { name: "w", exact: true })
		await q.waitFor()
		await page.waitForLoadState("networkidle")
		await q.press("Space")
		expect(await inputs.first().inputValue()).toBe("q")
		expect(await q.evaluate((key) => key.matches(":focus"))).toBe(true)
		await page.keyboard.press("Tab")
		expect(await w.evaluate((key) => key.matches(":focus"))).toBe(true)

		await inputs.nth(1).focus()
		await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
		let scrollY = await page.evaluate(() => window.scrollY)
		expect(scrollY).toBeGreaterThan(0)

		let z = keyboard.getByRole("button", { name: "z", exact: true })
		let box = await z.boundingBox()
		if (!box) throw new Error("Could not locate the Z key")
		let touch = await page.context().newCDPSession(page)
		await touch.send("Emulation.setTouchEmulationEnabled", { enabled: true })
		await touch.send("Input.dispatchTouchEvent", {
			type: "touchStart",
			touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }],
		})
		await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] })
		expect(await inputs.nth(1).inputValue()).toBe("z")
		expect(await page.evaluate(() => window.scrollY)).toBe(scrollY)
	})

	it("rejects an invalid guess", async (t) => {
		let page = await openApp(t)

		await register(page, uniqueAccount())
		await page.getByRole("button", { name: "Submit Guess" }).waitFor()
		await submitGuess(page, "zzzzz")
		await page.getByText("ZZZZZ is not a valid word").waitFor()
	})

	it("keeps a rejected virtual guess so the next key can edit it", async (t) => {
		let page = await openApp(t)

		await register(page, uniqueAccount())
		let keyboard = page.getByRole("group", { name: "Virtual keyboard" })
		let inputs = page.locator("#current-guess").getByLabel(/^letter \d$/)
		let z = keyboard.getByRole("button", { name: "z", exact: true })
		await z.waitFor()
		await page.waitForLoadState("networkidle")

		for (let index = 0; index < 5; index++) {
			await z.click()
		}
		await Promise.all([
			page.waitForResponse(
				(response) => response.request().redirectedFrom()?.method() === "POST" && response.ok(),
			),
			keyboard.getByRole("button", { name: "Enter", exact: true }).click(),
		])
		await page.getByText("ZZZZZ is not a valid word").waitFor()
		await page.waitForLoadState("networkidle")
		expect(await inputs.nth(0).inputValue()).toBe("z")
		expect(await inputs.nth(4).inputValue()).toBe("z")

		await keyboard.getByRole("button", { name: "Backspace", exact: true }).click()
		expect(await inputs.nth(0).inputValue()).toBe("")
		expect(await inputs.nth(4).inputValue()).toBe("z")
		await z.click()
		expect(await inputs.nth(0).inputValue()).toBe("z")
	})

	it("keeps focus on Backspace when later letters are filled", async (t) => {
		let page = await openApp(t)

		await register(page, uniqueAccount())
		await page.getByRole("button", { name: "Submit Guess" }).waitFor()

		let inputs = page.locator("#current-guess").getByLabel(/^letter \d$/)
		await inputs.first().waitFor()
		await page.waitForLoadState("networkidle")
		await inputs.first().focus()
		await page.keyboard.type("abc")
		expect(await inputs.nth(2).inputValue()).toBe("c")

		await inputs.nth(1).click()
		await page.keyboard.press("Backspace")

		expect(await inputs.nth(0).inputValue()).toBe("a")
		expect(await inputs.nth(1).inputValue()).toBe("")
		expect(await inputs.nth(2).inputValue()).toBe("c")
		expect(await page.evaluate(() => document.activeElement?.getAttribute("aria-label"))).toBe(
			"letter 2",
		)
	})
})
