import { loadEnvFile } from "node:process"

import { afterEach } from "remix/test"

const originalEnv = new Map<string, string | undefined>()

function setEnv(name: string, value: string | undefined) {
	if (value === undefined) {
		delete process.env[name]
	} else {
		process.env[name] = value
	}
}

export function stubEnv(name: string, value: string | undefined) {
	if (!originalEnv.has(name)) originalEnv.set(name, process.env[name])
	setEnv(name, value)
}

export function unstubAllEnv() {
	for (let [name, value] of originalEnv) setEnv(name, value)
	originalEnv.clear()
}

afterEach(unstubAllEnv)

export function globalSetup() {
	try {
		loadEnvFile(".env")
	} catch {}

	let defaults = {
		SESSION_SECRET: "thisisaverysecuresecret1234567890",
		DATABASE_URL: "postgresql://postgres:password@localhost:5432/remix_wordle_test",
		REDIS_URL: "redis://localhost:6379",
		NODE_ENV: "test",
		AWS_ACCESS_KEY_ID: "test-access-key",
		AWS_SECRET_ACCESS_KEY: "test-secret-key",
		AWS_REGION: "us-east-1",
		EMAIL_FROM: "wordle@mcan.sh",
	}
	for (let [name, value] of Object.entries(defaults)) {
		if (process.env[name] === undefined) stubEnv(name, value)
	}
	stubEnv("AWS_SES_CONFIGURATION_SET", "wordle-ses")

	let hooks = new URL("./register-node-hooks.mjs", import.meta.url)
	stubEnv(
		"NODE_OPTIONS",
		[process.env.NODE_OPTIONS, `--import=${hooks.href}`].filter(Boolean).join(" "),
	)
}

export function globalTeardown() {
	unstubAllEnv()
}
