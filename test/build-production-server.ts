import { spawn } from "node:child_process"

export const buildTimeoutMs = 160_000

export function productionEnv(): NodeJS.ProcessEnv {
	let env: NodeJS.ProcessEnv = { ...process.env }
	delete env.NODE_OPTIONS
	env.NODE_ENV = "production"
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

export function buildProductionServer(mode?: "e2e") {
	return new Promise<void>((resolve, reject) => {
		let proc = spawn("pnpm", mode ? ["build", "--mode", mode] : ["build"], {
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
