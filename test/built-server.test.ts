import { spawn } from "node:child_process"
import type { ChildProcess } from "node:child_process"
import { createServer } from "node:net"
import path from "node:path"

import { expect } from "remix/assert"
import { after, before, describe, it } from "remix/test"

const browserScriptPattern = /^\/assets\/entry\.browser-[A-Za-z0-9_-]+\.js$/
const stylesheetPattern = /^\/assets\/entry-[A-Za-z0-9_-]+\.css$/
const buildTimeoutMs = 160_000
const readyTimeoutMs = 10_000
const requestTimeoutMs = 5_000
const stopTimeoutMs = 5_000
const setupTimeoutMs = buildTimeoutMs + readyTimeoutMs + 10_000

let child: ChildProcess | undefined
let baseUrl = ""
let stdout = ""
let stderr = ""

function tagAttribute(tag: string, name: string) {
	let doubleQuoted = new RegExp(`\\b${name}="([^"]*)"`).exec(tag)
	if (doubleQuoted?.[1] != null) return doubleQuoted[1]
	let singleQuoted = new RegExp(`\\b${name}='([^']*)'`).exec(tag)
	return singleQuoted?.[1] ?? ""
}

function stylesheetHref(html: string) {
	let tags = html.match(/<link\b[^>]*>/g) ?? []
	let tag = tags.find((candidate) => tagAttribute(candidate, "rel") === "stylesheet") ?? ""
	return tagAttribute(tag, "href")
}

function moduleScriptTag(html: string) {
	let tags = html.match(/<script\b[^>]*>/g) ?? []
	return (
		tags.find((tag) => {
			let src = tagAttribute(tag, "src")
			return tagAttribute(tag, "type") === "module" && browserScriptPattern.test(src)
		}) ?? ""
	)
}

function assertSecurityHeaders(headers: Headers) {
	expect(headers.get("x-content-type-options")).toBe("nosniff")
	expect(headers.get("x-frame-options")).toBe("DENY")
	expect(headers.get("strict-transport-security")).toBe(
		"max-age=15552000; includeSubDomains; preload",
	)
	expect(headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin")
}

function cspDirectives(header: string) {
	let directives = new Map<string, Array<string>>()
	for (let part of header.split(";")) {
		let [name, ...values] = part.trim().split(/\s+/)
		if (name) directives.set(name, values)
	}
	return directives
}

function listenEphemeral() {
	return new Promise<number>((resolve, reject) => {
		let probe = createServer()
		probe.once("error", reject)
		probe.listen(0, "127.0.0.1", () => {
			let address = probe.address()
			if (address == null || typeof address === "string") {
				probe.close()
				reject(new Error("Could not reserve an ephemeral port"))
				return
			}
			let { port } = address
			probe.close((error) => {
				if (error) reject(error)
				else resolve(port)
			})
		})
	})
}

async function ephemeralPort() {
	for (let index = 0; index < 5; index += 1) {
		let port = await listenEphemeral()
		if (port !== 44100) return port
	}
	throw new Error("Could not reserve an ephemeral port other than 44100")
}

function productionEnv(): NodeJS.ProcessEnv {
	let env: NodeJS.ProcessEnv = { ...process.env }
	delete env.NODE_OPTIONS
	env.NODE_ENV = "production"
	return env
}

function childEnv(port: number): NodeJS.ProcessEnv {
	let env = productionEnv()
	env.DATABASE_URL = "postgresql://postgres:password@127.0.0.1:1/remix_wordle_test"
	env.REDIS_URL = "redis://127.0.0.1:1"
	env.PORT = String(port)
	env.SESSION_SECRET = "thisisaverysecuresecret1234567890"
	return env
}

function stopBuildTree(pid: number | undefined) {
	if (pid == null) return
	try {
		process.kill(-pid, "SIGKILL")
	} catch (error) {
		let code = error instanceof Error && "code" in error ? error.code : undefined
		if (code !== "ESRCH") throw error
	}
}

function buildProductionServer() {
	return new Promise<void>((resolve, reject) => {
		let proc = spawn("pnpm", ["build"], {
			env: productionEnv(),
			stdio: ["ignore", "ignore", "inherit"],
			detached: true,
		})
		let settled = false
		let timedOut = false
		let timer = setTimeout(() => {
			timedOut = true
			stopBuildTree(proc.pid)
			finish(new Error(`pnpm build timed out after ${buildTimeoutMs}ms`))
		}, buildTimeoutMs)

		function finish(error?: Error) {
			if (settled) return
			settled = true
			clearTimeout(timer)
			if (error) reject(error)
			else resolve()
		}

		proc.once("error", finish)
		proc.once("exit", (code, signal) => {
			if (timedOut) {
				finish(new Error(`pnpm build timed out after ${buildTimeoutMs}ms`))
				return
			}
			if (code === 0) {
				finish()
				return
			}
			stopBuildTree(proc.pid)
			finish(new Error(`pnpm build exited ${code ?? signal}`))
		})
	})
}

function startDraining(proc: ChildProcess) {
	proc.stdout?.setEncoding("utf8")
	proc.stderr?.setEncoding("utf8")
	proc.stdout?.on("data", (chunk: string) => {
		stdout += chunk
	})
	proc.stderr?.on("data", (chunk: string) => {
		stderr += chunk
	})
}

function waitForReady(proc: ChildProcess, port: number) {
	let ready = `App is running on http://localhost:${port}`
	if (stdout.includes(ready)) return Promise.resolve()

	return new Promise<void>((resolve, reject) => {
		let timer = setTimeout(() => {
			finish(new Error(`Timed out waiting for "${ready}".\nstdout:\n${stdout}\nstderr:\n${stderr}`))
		}, readyTimeoutMs)

		let onData = () => {
			if (stdout.includes(ready)) finish()
		}
		let onExit = (code: number | null, signal: NodeJS.Signals | null) => {
			finish(
				new Error(
					`Server exited before ready (code ${code}, signal ${signal}).\nstdout:\n${stdout}\nstderr:\n${stderr}`,
				),
			)
		}
		let onError = (error: Error) => {
			finish(error)
		}

		function finish(error?: Error) {
			clearTimeout(timer)
			proc.stdout?.off("data", onData)
			proc.off("exit", onExit)
			proc.off("error", onError)
			if (error) reject(error)
			else resolve()
		}

		proc.stdout?.on("data", onData)
		proc.once("exit", onExit)
		proc.once("error", onError)
	})
}

function waitForExit(proc: ChildProcess, timeoutMs: number) {
	if (proc.exitCode != null || proc.signalCode != null) return Promise.resolve(true)
	return new Promise<boolean>((resolve) => {
		let timer = setTimeout(() => {
			proc.off("exit", onExit)
			resolve(false)
		}, timeoutMs)
		let onExit = () => {
			clearTimeout(timer)
			resolve(true)
		}
		proc.once("exit", onExit)
	})
}

async function stopServer(proc: ChildProcess) {
	if (proc.exitCode != null || proc.signalCode != null) return
	proc.kill("SIGTERM")
	let stopped = await waitForExit(proc, stopTimeoutMs)
	if (stopped || proc.exitCode != null || proc.signalCode != null) return
	proc.kill("SIGKILL")
	await waitForExit(proc, stopTimeoutMs)
}

async function fetchPath(pathname: string, method = "GET") {
	return fetch(new URL(pathname, baseUrl), {
		method,
		headers: { connection: "close" },
		signal: AbortSignal.timeout(requestTimeoutMs),
	})
}

describe("built server", () => {
	before(
		async () => {
			await buildProductionServer()

			let port = await ephemeralPort()
			baseUrl = `http://127.0.0.1:${port}`
			child = spawn(process.execPath, [path.join(process.cwd(), "server.ts")], {
				cwd: process.cwd(),
				env: childEnv(port),
				stdio: ["ignore", "pipe", "pipe"],
			})
			startDraining(child)
			try {
				await waitForReady(child, port)
			} catch (error) {
				await stopServer(child)
				throw error
			}
		},
		{ timeout: setupTimeoutMs },
	)

	after(
		async () => {
			if (child) await stopServer(child)
		},
		{ timeout: 15_000 },
	)

	it("serves the landing page with production CSP and security headers", async () => {
		let response = await fetchPath("/")
		expect(response.status).toBe(200)
		expect(response.headers.get("content-type") ?? "").toMatch(/text\/html/)
		assertSecurityHeaders(response.headers)

		let html = await response.text()
		expect(html).toContain("<title>Remix Wordle — Play a daily five-letter word game</title>")
		expect(html).toContain("How to play")

		let csp = response.headers.get("content-security-policy") ?? ""
		let directives = cspDirectives(csp)
		expect(directives.get("default-src")).toEqual(["'none'"])
		let scriptSrc = directives.get("script-src") ?? []
		expect(scriptSrc).toContain("'self'")
		expect(directives.get("connect-src")).toEqual(["'self'"])
		expect(directives.get("style-src")).toEqual(["'self'"])

		let nonceToken = scriptSrc.find((value) => value.startsWith("'nonce-") && value.endsWith("'"))
		expect(nonceToken).toBeDefined()
		let nonce = nonceToken?.slice("'nonce-".length, -1) ?? ""
		expect(nonce.length).toBeGreaterThan(0)

		let script = moduleScriptTag(html)
		let scriptPath = tagAttribute(script, "src")
		let stylesheet = stylesheetHref(html)
		expect(scriptPath).toMatch(browserScriptPattern)
		expect(stylesheet).toMatch(stylesheetPattern)
		expect(tagAttribute(script, "nonce")).toBe(nonce)

		let scriptNonces = (html.match(/<script\b[^>]*>/g) ?? [])
			.map((tag) => tagAttribute(tag, "nonce"))
			.filter((value) => value !== "")
		expect(scriptNonces.length).toBeGreaterThan(0)
		for (let scriptNonce of scriptNonces) {
			expect(scriptNonce).toBe(nonce)
		}
	})

	it("serves hashed assets with a one-hour cache", async () => {
		let response = await fetchPath("/")
		let html = await response.text()
		let stylesheet = stylesheetHref(html)
		let scriptPath = tagAttribute(moduleScriptTag(html), "src")
		expect(stylesheet).toMatch(stylesheetPattern)
		expect(scriptPath).toMatch(browserScriptPattern)

		let css = await fetchPath(stylesheet)
		expect(css.status).toBe(200)
		expect(css.headers.get("content-type") ?? "").toMatch(/text\/css/)
		expect(css.headers.get("cache-control")).toBe("public, max-age=3600")

		let js = await fetchPath(scriptPath)
		expect(js.status).toBe(200)
		expect(js.headers.get("content-type") ?? "").toMatch(/javascript/)
		expect(js.headers.get("cache-control")).toBe("public, max-age=3600")
	})

	it("answers HEAD / with 200", async () => {
		let response = await fetchPath("/", "HEAD")
		expect(response.status).toBe(200)
	})

	it("returns ERROR from /health without a database", { timeout: 8_000 }, async () => {
		let response = await fetchPath("/health")
		expect(response.status).toBe(500)
		expect(await response.text()).toBe("ERROR")
		assertSecurityHeaders(response.headers)
		expect(response.headers.get("content-security-policy")).toBeNull()
	})
})
