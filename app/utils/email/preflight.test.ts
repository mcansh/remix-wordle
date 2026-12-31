import { spawn } from "node:child_process"
import { createServer } from "node:http"
import type { IncomingMessage, ServerResponse } from "node:http"

import { expect } from "remix/assert"
import { describe, it } from "remix/test"

type Reply = {
	status?: number
	error?: string
	body: object
}

type RequestRecord = {
	method: string | undefined
	path: string | undefined
	authorization: string | undefined
	body: string
}

const environment = {
	AWS_ACCESS_KEY_ID: "fake-test-key",
	AWS_SECRET_ACCESS_KEY: "fake-test-secret",
	AWS_REGION: "eu-west-1",
	EMAIL_FROM: "wordle@mcan.sh",
	AWS_SES_CONFIGURATION_SET: "wordle-ses",
}

function success(request: RequestRecord): Reply {
	switch (request.path) {
		case "/v2/email/account":
			return { body: { ProductionAccessEnabled: true, SendingEnabled: true } }
		case "/v2/email/identities/mcan.sh":
			return { body: { VerifiedForSendingStatus: true } }
		case "/v2/email/configuration-sets/wordle-ses":
			return {
				body: { ConfigurationSetName: "wordle-ses", SendingOptions: { SendingEnabled: true } },
			}
		case "/v2/email/outbound-emails":
			return { body: { MessageId: "smoke-message-id" } }
		default:
			return { status: 404, error: "NotFoundException", body: {} }
	}
}

async function recordRequest(
	request: IncomingMessage,
	response: ServerResponse,
	records: Array<RequestRecord>,
	reply: (record: RequestRecord) => Reply,
) {
	let chunks: Array<Buffer> = []
	for await (let chunk of request) {
		chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
	}
	let record = {
		method: request.method,
		path: request.url && decodeURIComponent(request.url),
		authorization: request.headers.authorization,
		body: Buffer.concat(chunks).toString("utf8"),
	}
	records.push(record)
	let result = reply(record)
	response.writeHead(result.status ?? 200, {
		"Content-Type": "application/json",
		...(result.error && { "x-amzn-errortype": result.error }),
	})
	response.end(JSON.stringify(result.body))
}

async function run(
	args: Array<string> = ["preflight"],
	overrides: Record<string, string | undefined> = {},
	reply = success,
) {
	let records: Array<RequestRecord> = []
	let server = createServer((request, response) => {
		void recordRequest(request, response, records, reply)
	})
	try {
		await new Promise<void>((resolve, reject) => {
			server.once("error", reject)
			server.listen(0, "127.0.0.1", resolve)
		})
		let address = server.address()
		if (!address || typeof address === "string") throw new Error("Missing test server address")

		// The subprocess has fake credentials and a loopback-only SDK endpoint.
		// It never inherits the invoking shell's AWS credentials or endpoints.
		let child = spawn(process.execPath, ["scripts/ses-check.ts", ...args], {
			env: {
				...environment,
				...overrides,
				AWS_ENDPOINT_URL: `http://127.0.0.1:${address.port}`,
				AWS_CONFIG_FILE: "/dev/null",
				AWS_SHARED_CREDENTIALS_FILE: "/dev/null",
			},
		})
		let output = ""
		child.stdout.on("data", (chunk) => {
			output += String(chunk)
		})
		child.stderr.on("data", (chunk) => {
			output += String(chunk)
		})
		let code = await new Promise<number | null>((resolve, reject) => {
			child.once("error", reject)
			child.once("close", resolve)
		})
		return { code, output, records }
	} finally {
		await new Promise<void>((resolve) => server.close(() => resolve()))
	}
}

describe("SES deployment CLI", () => {
	it("checks the configured region and inherited sender identity without sending email", async () => {
		let result = await run()
		expect(result.code).toBe(0)
		expect(result.output).toContain("SES preflight passed in eu-west-1")
		expect(result.records.map((record) => record.path)).toEqual([
			"/v2/email/account",
			"/v2/email/identities/wordle@mcan.sh",
			"/v2/email/identities/mcan.sh",
			"/v2/email/configuration-sets/wordle-ses",
		])
		for (let record of result.records) {
			expect(record.method).toBe("GET")
			expect(record.authorization).toContain("Credential=fake-test-key/")
			expect(record.authorization).toContain("/eu-west-1/ses/aws4_request")
		}
	})

	it("uses the application defaults when optional SES settings are absent", async () => {
		let result = await run(["preflight"], {
			AWS_REGION: undefined,
			EMAIL_FROM: undefined,
			AWS_SES_CONFIGURATION_SET: undefined,
		})
		expect(result.code).toBe(0)
		expect(result.output).toContain("SES preflight passed in us-east-1")
		expect(result.records.map((record) => record.path)).toContain(
			"/v2/email/identities/wordle@mcan.sh",
		)
		expect(result.records.map((record) => record.path)).toContain(
			"/v2/email/configuration-sets/wordle-ses",
		)
	})

	it("accepts an explicitly verified mailbox without querying the domain", async () => {
		let result = await run(["preflight"], {}, (request) =>
			request.path === "/v2/email/identities/wordle@mcan.sh"
				? { body: { VerifiedForSendingStatus: true } }
				: success(request),
		)
		expect(result.code).toBe(0)
		expect(result.records.length).toBe(3)
	})

	it("retries a throttled inherited domain identity lookup", async () => {
		let domainLookups = 0
		let result = await run(["preflight"], {}, (request) => {
			if (request.path === "/v2/email/identities/mcan.sh") {
				domainLookups++
				if (domainLookups === 1) {
					return { status: 429, error: "TooManyRequestsException", body: {} }
				}
			}
			return success(request)
		})
		expect(result.code).toBe(0)
		expect(result.output).toContain("SES preflight passed in eu-west-1")
		expect(result.records.map((record) => record.path)).toEqual([
			"/v2/email/account",
			"/v2/email/identities/wordle@mcan.sh",
			"/v2/email/identities/mcan.sh",
			"/v2/email/identities/mcan.sh",
			"/v2/email/configuration-sets/wordle-ses",
		])
		expect(result.records.every((record) => record.method === "GET")).toBe(true)
	})

	it("rejects missing credentials, invalid region, sender or configuration set before network access", async () => {
		for (let overrides of [
			{ AWS_ACCESS_KEY_ID: "" },
			{ AWS_SECRET_ACCESS_KEY: "   " },
			{ AWS_REGION: " " },
			{ AWS_REGION: "not-a-region" },
			{ EMAIL_FROM: "invalid" },
			{ AWS_SES_CONFIGURATION_SET: "" },
			{ AWS_SES_CONFIGURATION_SET: "wrong-set" },
		]) {
			let result = await run(["preflight"], overrides)
			expect(result.code).toBe(1)
			expect(result.records.length).toBe(0)
		}
	})

	it("fails closed on invalid credentials or IAM denial and does not log raw AWS errors", async () => {
		for (let error of ["UnrecognizedClientException", "AccessDeniedException"]) {
			let result = await run(["preflight"], {}, () => ({
				status: 403,
				error,
				body: { message: "private@example.com fake-test-secret reset-token" },
			}))
			expect(result.code).toBe(1)
			expect(result.output).toContain("GetAccount")
			expect(result.output).not.toContain("private@example.com")
			expect(result.output).not.toContain("fake-test-secret")
			expect(result.output).not.toContain("reset-token")
			expect(result.records.length).toBe(1)
		}
	})

	it("rejects an account in the sandbox or with sending disabled", async () => {
		for (let body of [
			{ ProductionAccessEnabled: false, SendingEnabled: true },
			{ ProductionAccessEnabled: true, SendingEnabled: false },
			{},
		]) {
			let result = await run(["preflight"], {}, () => ({ body }))
			expect(result.code).toBe(1)
			expect(result.records.length).toBe(1)
		}
	})

	it("rejects an unverified identity and does not swallow IAM failures", async () => {
		for (let reply of [
			{ body: { VerifiedForSendingStatus: false } },
			{ status: 403, error: "AccessDeniedException", body: {} },
		]) {
			let result = await run(["preflight"], {}, (request) =>
				request.path?.startsWith("/v2/email/identities/") ? reply : success(request),
			)
			expect(result.code).toBe(1)
			expect(result.records.some((record) => record.path?.includes("configuration-sets"))).toBe(
				false,
			)
			if (reply.status === 403) expect(result.records.length).toBe(2)
		}
	})

	it("rejects a missing or disabled configuration set", async () => {
		for (let reply of [
			{ status: 404, error: "NotFoundException", body: {} },
			{ body: { ConfigurationSetName: "wordle-ses", SendingOptions: { SendingEnabled: false } } },
		]) {
			let result = await run(["preflight"], {}, (request) =>
				request.path?.includes("configuration-sets") ? reply : success(request),
			)
			expect(result.code).toBe(1)
			expect(result.records.every((record) => record.method === "GET")).toBe(true)
		}
	})

	it("does not send without a separately and explicitly invoked smoke recipient", async () => {
		for (let args of [
			["smoke"],
			["smoke", "player@example.com"],
			["smoke", "--send-to", "a@example.com,b@example.com"],
			["preflight", "--send-to", "player@example.com"],
		]) {
			let result = await run(args)
			expect(result.code).toBe(1)
			expect(result.records.length).toBe(0)
		}
	})

	it("does not send a smoke message if preflight fails", async () => {
		let result = await run(["smoke", "--send-to", "test@example.com"], {}, () => ({
			body: { ProductionAccessEnabled: false, SendingEnabled: true },
		}))
		expect(result.code).toBe(1)
		expect(result.records.length).toBe(1)
		expect(result.records[0]?.method).toBe("GET")
	})

	it("sends one token-free smoke message through the configured sender and configuration set", async () => {
		let result = await run(["smoke", "--send-to", "test@example.com"], {
			EMAIL_REPLY_TO: "support@mcan.sh",
		})
		expect(result.code).toBe(0)
		let sends = result.records.filter((record) => record.method === "POST")
		expect(sends.length).toBe(1)
		expect(sends[0]?.path).toBe("/v2/email/outbound-emails")
		let body = JSON.parse(sends[0]!.body)
		expect(body.FromEmailAddress).toBe("wordle@mcan.sh")
		expect(body.Destination.ToAddresses).toEqual(["test@example.com"])
		expect(body.ConfigurationSetName).toBe("wordle-ses")
		expect(body.ReplyToAddresses).toEqual(["support@mcan.sh"])
		expect(body.Content.Simple.Body.Text.Data).toContain("No password reset was requested.")
		expect(sends[0]!.body).not.toContain("reset-password/")
		expect(result.output).toContain("MessageId: smoke-message-id")
		expect(result.output).toContain("Verify the inbox and Sessy delivery event.")
	})

	it("fails on smoke rejection without retrying or exposing the recipient", async () => {
		let result = await run(["smoke", "--send-to", "test@example.com"], {}, (request) =>
			request.method === "POST"
				? {
						status: 503,
						error: "ServiceUnavailableException",
						body: { message: "test@example.com" },
					}
				: success(request),
		)
		expect(result.code).toBe(1)
		expect(result.records.filter((record) => record.method === "POST").length).toBe(1)
		expect(result.output).toContain("SendEmail")
		expect(result.output).not.toContain("test@example.com")
	})
})
