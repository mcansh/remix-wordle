import { expect } from "remix/assert"
import { after, before, beforeEach, describe, it } from "remix/test"

import { router } from "#app/router.ts"
import {
	assertContains,
	assertNotContains,
	getSessionCookie,
	requestWithSession,
} from "#test/helpers.ts"
import { getRedisKeys, getRedisTtl, getRedisValue, redis, resetDbMocks } from "#test/mocks/db.ts"

type PostmarkRequest = {
	headers: Headers
	body: {
		From: string
		To: string
		Subject: string
		TextBody: string
		HtmlBody?: string
	}
}

let postmarkRequests: Array<PostmarkRequest> = []
let postmarkStatus = 200
const originalFetch = globalThis.fetch

function requestUrl(input: RequestInfo | URL) {
	if (typeof input === "string") return input
	if (input instanceof URL) return input.href
	return input.url
}

function extractResetToken(text: string) {
	let match = text.match(/\/reset-password\/([A-Za-z0-9_-]+)/)
	if (!match?.[1]) {
		throw new Error(`Could not find a reset token in: ${text}`)
	}
	return match[1]
}

async function submitForgotPassword(email: string) {
	return router.fetch("https://wordle.mcan.sh/forgot-password", {
		method: "POST",
		body: new URLSearchParams({ email }),
	})
}

describe("password reset", () => {
	before(() => {
		globalThis.fetch = async (input, init) => {
			if (requestUrl(input) === "https://api.postmarkapp.com/email") {
				let request = new Request(input, init)
				postmarkRequests.push({
					headers: request.headers,
					body: (await request.json()) as PostmarkRequest["body"],
				})
				if (postmarkStatus !== 200) {
					return new Response("unavailable", { status: postmarkStatus })
				}
				return Response.json({ MessageID: "test-message" })
			}
			return originalFetch(input, init)
		}
	})

	beforeEach(() => {
		resetDbMocks()
		postmarkRequests = []
		postmarkStatus = 200
	})

	after(() => {
		globalThis.fetch = originalFetch
	})

	it("renders the forgot-password page", async () => {
		let response = await router.fetch("https://wordle.mcan.sh/forgot-password")
		expect(response.status).toBe(200)
		let html = await response.text()
		assertContains(html, "Forgot Password - Remix Wordle")
		assertContains(html, "Send reset link")
	})

	it("sends a Postmark reset email for an existing user and stores a hashed token", async () => {
		let response = await submitForgotPassword("testuser@example.com")
		expect(response.status).toBe(200)
		let html = await response.text()
		assertContains(
			html,
			"If an account exists for that email, you will receive a link to reset your password.",
		)
		assertNotContains(html, "Demo Mode")

		expect(postmarkRequests.length).toBe(1)
		let sent = postmarkRequests[0]!
		expect(sent.headers.get("x-postmark-server-token")).toBe("test-postmark-token")
		expect(sent.headers.get("accept")).toBe("application/json")
		expect(sent.headers.get("content-type")).toBe("application/json")
		expect(sent.body.From).toBe("noreply@wordle.mcan.sh")
		expect(sent.body.To).toBe("testuser@example.com")
		expect(sent.body.TextBody).toContain("https://wordle.mcan.sh/reset-password/")

		let token = extractResetToken(sent.body.TextBody)
		let keys = getRedisKeys().filter((key) => key.startsWith("password-reset:"))
		expect(keys.length).toBe(1)
		expect(keys[0]).not.toContain(token)
		expect(getRedisValue(keys[0]!)).toBe("user-test")
		expect(getRedisTtl(keys[0]!)).toBe(3600)
	})

	it("returns the same confirmation for an unknown email and sends no message", async () => {
		let response = await submitForgotPassword("missing@example.com")
		expect(response.status).toBe(200)
		let html = await response.text()
		assertContains(
			html,
			"If an account exists for that email, you will receive a link to reset your password.",
		)
		expect(postmarkRequests.length).toBe(0)
		expect(getRedisKeys().filter((key) => key.startsWith("password-reset:")).length).toBe(0)
	})

	it("resets the password with a valid token and rejects replay", async () => {
		await submitForgotPassword("testuser@example.com")
		let token = extractResetToken(postmarkRequests[0]!.body.TextBody)

		let resetPage = await router.fetch(`https://wordle.mcan.sh/reset-password/${token}`)
		expect(resetPage.status).toBe(200)
		let resetHtml = await resetPage.text()
		assertContains(resetHtml, "Reset Password - Remix Wordle")

		let resetResponse = await router.fetch(`https://wordle.mcan.sh/reset-password/${token}`, {
			method: "POST",
			body: new URLSearchParams({
				password: "brandnewpassword",
				confirmPassword: "brandnewpassword",
			}),
		})
		expect(resetResponse.status).toBe(200)
		assertContains(await resetResponse.text(), "Password reset successfully")

		let loginResponse = await router.fetch("https://wordle.mcan.sh/login", {
			method: "POST",
			body: new URLSearchParams({
				email: "testuser@example.com",
				password: "brandnewpassword",
			}),
			redirect: "manual",
		})
		expect(loginResponse.status).toBe(302)
		expect(loginResponse.headers.get("Location")).toBe("/")

		let replay = await router.fetch(`https://wordle.mcan.sh/reset-password/${token}`, {
			method: "POST",
			body: new URLSearchParams({
				password: "anothernewpassword",
				confirmPassword: "anothernewpassword",
			}),
			redirect: "manual",
		})
		expect(replay.status).toBe(302)
		let cookie = getSessionCookie(replay)
		let location = replay.headers.get("Location")!
		let followUp = await router.fetch(
			requestWithSession("https://wordle.mcan.sh" + location, cookie!),
		)
		assertContains(await followUp.text(), "Invalid or expired reset token.")
	})

	it("rejects an expired token", async () => {
		await submitForgotPassword("testuser@example.com")
		let token = extractResetToken(postmarkRequests[0]!.body.TextBody)
		for (let key of getRedisKeys()) {
			await redis.del(key)
		}

		let response = await router.fetch(`https://wordle.mcan.sh/reset-password/${token}`, {
			method: "POST",
			body: new URLSearchParams({
				password: "brandnewpassword",
				confirmPassword: "brandnewpassword",
			}),
			redirect: "manual",
		})
		expect(response.status).toBe(302)
		let cookie = getSessionCookie(response)
		let location = response.headers.get("Location")!
		let followUp = await router.fetch(
			requestWithSession("https://wordle.mcan.sh" + location, cookie!),
		)
		assertContains(await followUp.text(), "Invalid or expired reset token.")
	})

	it("rejects an invalid token", async () => {
		let response = await router.fetch("https://wordle.mcan.sh/reset-password/not-a-real-token", {
			method: "POST",
			body: new URLSearchParams({
				password: "brandnewpassword",
				confirmPassword: "brandnewpassword",
			}),
			redirect: "manual",
		})
		expect(response.status).toBe(302)
		let cookie = getSessionCookie(response)
		let location = response.headers.get("Location")!
		let followUp = await router.fetch(
			requestWithSession("https://wordle.mcan.sh" + location, cookie!),
		)
		assertContains(await followUp.text(), "Invalid or expired reset token.")
	})

	it("rejects a short password without consuming the token", async () => {
		await submitForgotPassword("testuser@example.com")
		let token = extractResetToken(postmarkRequests[0]!.body.TextBody)

		let shortResponse = await router.fetch(`https://wordle.mcan.sh/reset-password/${token}`, {
			method: "POST",
			body: new URLSearchParams({
				password: "short",
				confirmPassword: "short",
			}),
			redirect: "manual",
		})
		expect(shortResponse.status).toBe(302)
		let cookie = getSessionCookie(shortResponse)
		let location = shortResponse.headers.get("Location")!
		let followUp = await router.fetch(
			requestWithSession("https://wordle.mcan.sh" + location, cookie!),
		)
		assertContains(await followUp.text(), "Password must be at least 10 characters long.")

		let resetResponse = await router.fetch(`https://wordle.mcan.sh/reset-password/${token}`, {
			method: "POST",
			body: new URLSearchParams({
				password: "brandnewpassword",
				confirmPassword: "brandnewpassword",
			}),
		})
		expect(resetResponse.status).toBe(200)
		assertContains(await resetResponse.text(), "Password reset successfully")
	})

	it("keeps the previous reset link when a replacement email is rejected", async () => {
		await submitForgotPassword("testuser@example.com")
		let firstToken = extractResetToken(postmarkRequests[0]!.body.TextBody)
		for (let key of getRedisKeys()) {
			if (key.startsWith("password-reset-cooldown:")) {
				await redis.del(key)
			}
		}

		postmarkStatus = 503
		let failed = await submitForgotPassword("testuser@example.com")
		expect(failed.status).toBe(200)
		assertContains(
			await failed.text(),
			"If an account exists for that email, you will receive a link to reset your password.",
		)

		let resetResponse = await router.fetch(`https://wordle.mcan.sh/reset-password/${firstToken}`, {
			method: "POST",
			body: new URLSearchParams({
				password: "brandnewpassword",
				confirmPassword: "brandnewpassword",
			}),
		})
		expect(resetResponse.status).toBe(200)
		assertContains(await resetResponse.text(), "Password reset successfully")
	})
})
