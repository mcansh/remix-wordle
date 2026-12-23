import type { SendEmailCommand } from "@aws-sdk/client-sesv2"
import { expect } from "remix/assert"
import { describe, it } from "remix/test"

import { createConsoleTransport } from "./console.ts"
import { resolveEmailTransport } from "./index.ts"
import { createSesTransport } from "./ses.ts"
import type { SesSendClient } from "./ses.ts"

function createRecordingClient(options?: { error?: Error }) {
	let commands: Array<SendEmailCommand> = []
	let client: SesSendClient = {
		async send(command) {
			commands.push(command)
			if (options?.error) throw options.error
			return { MessageId: "abc" }
		},
	}
	return { client, commands }
}

describe("SES transport", () => {
	it("sends a SendEmailCommand with from, to, subject, text, html, configuration set, and reply-to", async () => {
		let { client, commands } = createRecordingClient()
		let transport = createSesTransport({
			region: "us-east-1",
			accessKeyId: "AKIATEST",
			secretAccessKey: "secret",
			configurationSet: "wordle-ses",
			replyTo: "support@wordle.mcan.sh",
			client,
		})

		await transport.send({
			to: "player@example.com",
			from: "noreply@wordle.mcan.sh",
			subject: "Reset your Remix Wordle password",
			text: "Reset link",
			html: "<p>Reset link</p>",
		})

		expect(commands.length).toBe(1)
		expect(commands[0]!.input).toEqual({
			FromEmailAddress: "noreply@wordle.mcan.sh",
			Destination: {
				ToAddresses: ["player@example.com"],
			},
			Content: {
				Simple: {
					Subject: {
						Data: "Reset your Remix Wordle password",
						Charset: "UTF-8",
					},
					Body: {
						Text: {
							Data: "Reset link",
							Charset: "UTF-8",
						},
						Html: {
							Data: "<p>Reset link</p>",
							Charset: "UTF-8",
						},
					},
				},
			},
			ReplyToAddresses: ["support@wordle.mcan.sh"],
			ConfigurationSetName: "wordle-ses",
		})
	})

	it("prefers a message replyTo over the transport default", async () => {
		let { client, commands } = createRecordingClient()
		let transport = createSesTransport({
			region: "us-east-1",
			accessKeyId: "AKIATEST",
			secretAccessKey: "secret",
			replyTo: "default@wordle.mcan.sh",
			client,
		})

		await transport.send({
			to: "player@example.com",
			from: "noreply@wordle.mcan.sh",
			subject: "Reset your Remix Wordle password",
			text: "Reset link",
			replyTo: ["help@wordle.mcan.sh", "support@wordle.mcan.sh"],
		})

		expect(commands[0]!.input.ReplyToAddresses).toEqual([
			"help@wordle.mcan.sh",
			"support@wordle.mcan.sh",
		])
		expect(commands[0]!.input.ConfigurationSetName).toBeUndefined()
		expect(commands[0]!.input.Content?.Simple?.Body?.Html).toBeUndefined()
	})

	it("omits ConfigurationSetName when the configuration set is empty", async () => {
		let { client, commands } = createRecordingClient()
		let transport = createSesTransport({
			region: "us-east-1",
			accessKeyId: "AKIATEST",
			secretAccessKey: "secret",
			configurationSet: "   ",
			client,
		})

		await transport.send({
			to: "player@example.com",
			from: "noreply@wordle.mcan.sh",
			subject: "Reset your Remix Wordle password",
			text: "Reset link",
		})

		expect(commands[0]!.input.ConfigurationSetName).toBeUndefined()
		expect(commands[0]!.input.ReplyToAddresses).toBeUndefined()
	})

	it("wraps SES client failures", async () => {
		let { client } = createRecordingClient({ error: new Error("MessageRejected") })
		let transport = createSesTransport({
			region: "us-east-1",
			accessKeyId: "AKIATEST",
			secretAccessKey: "secret",
			client,
		})

		await expect(
			transport.send({
				to: "player@example.com",
				from: "noreply@wordle.mcan.sh",
				subject: "Reset your Remix Wordle password",
				text: "Reset link",
			}),
		).rejects.toThrow("SES rejected the email: MessageRejected")
	})
})

describe("email transport selection", () => {
	it("throws in production when AWS credentials are missing", () => {
		expect(() =>
			resolveEmailTransport({
				nodeEnv: "production",
				region: "us-east-1",
			}),
		).toThrow(
			"AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY are required in production to send email",
		)
	})

	it("falls back to the console transport in test when AWS credentials are unset", async () => {
		let lines: Array<string> = []
		let original = console.log
		console.log = (message?: unknown) => {
			lines.push(String(message))
		}

		try {
			let transport = resolveEmailTransport({
				nodeEnv: "test",
				region: "us-east-1",
			})
			await transport.send({
				to: "player@example.com",
				from: "noreply@wordle.mcan.sh",
				subject: "Reset your Remix Wordle password",
				text: "https://wordle.mcan.sh/reset-password/dev-token",
			})
		} finally {
			console.log = original
		}

		expect(lines.join("\n")).toContain("https://wordle.mcan.sh/reset-password/dev-token")
	})

	it("falls back to the console transport in development when only one AWS credential is set", async () => {
		let lines: Array<string> = []
		let original = console.log
		console.log = (message?: unknown) => {
			lines.push(String(message))
		}

		try {
			let transport = resolveEmailTransport({
				nodeEnv: "development",
				region: "us-east-1",
				accessKeyId: "AKIATEST",
			})
			await transport.send({
				to: "player@example.com",
				from: "noreply@wordle.mcan.sh",
				subject: "Reset your Remix Wordle password",
				text: "https://wordle.mcan.sh/reset-password/dev-token",
			})
		} finally {
			console.log = original
		}

		expect(lines.join("\n")).toContain("console transport")
	})
})

describe("console transport", () => {
	it("logs console transport messages", async () => {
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

		expect(lines.join("\n")).toContain("https://wordle.mcan.sh/reset-password/dev-token")
	})
})
