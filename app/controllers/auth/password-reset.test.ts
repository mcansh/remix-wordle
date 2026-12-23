import { createServer } from "node:http"
import type { IncomingMessage, ServerResponse } from "node:http"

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

type SesSendEmailRequest = {
	FromEmailAddress: string
	Destination: {
		ToAddresses: Array<string>
	}
	Content: {
		Simple: {
			Subject: { Data: string }
			Body: {
				Text: { Data: string }
				Html?: { Data: string }
			}
		}
	}
	ConfigurationSetName?: string
	ReplyToAddresses?: Array<string>
}

let sesRequests: Array<SesSendEmailRequest> = []
let sesStatus = 200
let sesServer: ReturnType<typeof createServer> | undefined
const originalEndpoint = process.env.AWS_ENDPOINT_URL

function extractResetToken(text: string) {
	let match = text.match(/\/reset-password\/([A-Za-z0-9_-]+)/)
	if (!match?.[1]) {
		throw new Error(`Could not find a reset token in: ${text}`)
	}
	return match[1]
}

async function readBody(request: IncomingMessage) {
	let chunks: Array<Buffer> = []
	for await (let chunk of request) {
		chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
	}
	return Buffer.concat(chunks).toString("utf8")
}

async function handleSesRequest(request: IncomingMessage, response: ServerResponse) {
	if (request.method !== "POST" || request.url !== "/v2/email/outbound-emails") {
		response.writeHead(404)
		response.end()
		return
	}

	sesRequests.push(JSON.parse(await readBody(request)) as SesSendEmailRequest)
	if (sesStatus !== 200) {
		response.writeHead(sesStatus, { "content-type": "application/json" })
		response.end(JSON.stringify({ message: "unavailable" }))
		return
	}

	response.writeHead(200, { "content-type": "application/json" })
	response.end(JSON.stringify({ MessageId: "test-message" }))
}

async function submitForgotPassword(email: string) {
	return router.fetch("https://wordle.mcan.sh/forgot-password", {
		method: "POST",
		body: new URLSearchParams({ email }),
	})
}

describe("password reset", () => {
	before(async () => {
		sesServer = createServer((request, response) => {
			void handleSesRequest(request, response)
		})
		await new Promise<void>((resolve, reject) => {
			sesServer!.once("error", reject)
			sesServer!.listen(0, "127.0.0.1", () => resolve())
		})
		let address = sesServer.address()
		if (address == null || typeof address === "string") {
			throw new Error("Could not bind the SES test server")
		}
		process.env.AWS_ENDPOINT_URL = `http://127.0.0.1:${address.port}`
	})

	beforeEach(() => {
		resetDbMocks()
		sesRequests = []
		sesStatus = 200
	})

	after(async () => {
		if (originalEndpoint == null) {
			delete process.env.AWS_ENDPOINT_URL
		} else {
			process.env.AWS_ENDPOINT_URL = originalEndpoint
		}
		await new Promise<void>((resolve, reject) => {
			if (!sesServer) {
				resolve()
				return
			}
			sesServer.close((error) => {
				if (error) reject(error)
				else resolve()
			})
		})
	})

	it("renders the forgot-password page", async () => {
		let response = await router.fetch("https://wordle.mcan.sh/forgot-password")
		expect(response.status).toBe(200)
		let html = await response.text()
		assertContains(html, "Forgot Password - Remix Wordle")
		assertContains(html, "Send reset link")
	})

	it("sends an SES reset email for an existing user and stores a hashed token", async () => {
		let response = await submitForgotPassword("testuser@example.com")
		expect(response.status).toBe(200)
		let html = await response.text()
		assertContains(
			html,
			"If an account exists for that email, you will receive a link to reset your password.",
		)
		assertNotContains(html, "Demo Mode")

		expect(sesRequests.length).toBe(1)
		let sent = sesRequests[0]!
		expect(sent.FromEmailAddress).toBe("noreply@wordle.mcan.sh")
		expect(sent.Destination.ToAddresses).toEqual(["testuser@example.com"])
		expect(sent.ConfigurationSetName).toBe("wordle-ses")
		expect(sent.Content.Simple.Body.Text.Data).toContain("https://wordle.mcan.sh/reset-password/")
		expect(sent.Content.Simple.Body.Html?.Data).toContain("ses:no-track")

		let token = extractResetToken(sent.Content.Simple.Body.Text.Data)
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
		expect(sesRequests.length).toBe(0)
		expect(getRedisKeys().filter((key) => key.startsWith("password-reset:")).length).toBe(0)
	})

	it("resets the password with a valid token and rejects replay", async () => {
		await submitForgotPassword("testuser@example.com")
		let token = extractResetToken(sesRequests[0]!.Content.Simple.Body.Text.Data)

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
		let token = extractResetToken(sesRequests[0]!.Content.Simple.Body.Text.Data)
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
		let token = extractResetToken(sesRequests[0]!.Content.Simple.Body.Text.Data)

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
		let firstToken = extractResetToken(sesRequests[0]!.Content.Simple.Body.Text.Data)
		for (let key of getRedisKeys()) {
			if (key.startsWith("password-reset-cooldown:")) {
				await redis.del(key)
			}
		}

		sesStatus = 503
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
