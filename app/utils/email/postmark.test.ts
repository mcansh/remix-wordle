import { http, HttpResponse } from "msw"
import { setupServer } from "msw/node"
import { expect } from "remix/assert"
import { after, afterEach, before, describe, it } from "remix/test"

import { createConsoleTransport } from "./console.ts"
import { createPostmarkTransport } from "./postmark.ts"

let lastRequest: { headers: Headers; body: unknown } | undefined

const server = setupServer(
	http.post("https://api.postmarkapp.com/email", async ({ request }) => {
		lastRequest = {
			headers: request.headers,
			body: await request.json(),
		}
		return HttpResponse.json({ MessageID: "abc" })
	}),
)

describe("email transports", () => {
	before(() => {
		server.listen({ onUnhandledRequest: "error" })
	})

	afterEach(() => {
		lastRequest = undefined
		server.resetHandlers()
	})

	after(() => {
		server.close()
	})

	it("posts a Postmark payload with the server token", async () => {
		let transport = createPostmarkTransport("server-token")
		await transport.send({
			to: "player@example.com",
			from: "noreply@wordle.mcan.sh",
			subject: "Reset your Remix Wordle password",
			text: "Reset link",
			html: "<p>Reset link</p>",
		})

		expect(lastRequest).toBeTruthy()
		expect(lastRequest!.headers.get("x-postmark-server-token")).toBe("server-token")
		expect(lastRequest!.body).toEqual({
			From: "noreply@wordle.mcan.sh",
			To: "player@example.com",
			Subject: "Reset your Remix Wordle password",
			TextBody: "Reset link",
			HtmlBody: "<p>Reset link</p>",
			MessageStream: "outbound",
		})
	})

	it("logs console transport messages without calling Postmark", async () => {
		let lines: Array<string> = []
		let original = console.log
		console.log = (message?: unknown) => {
			lines.push(String(message))
		}

		try {
			await createConsoleTransport().send({
				to: "player@example.com",
				from: "noreply@wordle.mcan.sh",
				subject: "Reset your Remix Wordle password",
				text: "https://wordle.mcan.sh/reset-password/dev-token",
			})
		} finally {
			console.log = original
		}

		expect(lastRequest).toBeUndefined()
		expect(lines.join("\n")).toContain("https://wordle.mcan.sh/reset-password/dev-token")
	})
})
