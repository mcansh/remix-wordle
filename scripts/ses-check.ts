import {
	isMailbox,
	preflightSes,
	readSesDeploymentConfig,
	SesDeploymentError,
	smokeTestSes,
} from "#app/utils/email/preflight.ts"
import { createSesClient } from "#app/utils/email/ses.ts"

async function main(args: Array<string>) {
	let [mode, flag, recipient] = args
	let smoke = mode === "smoke" && args.length === 3 && flag === "--send-to" && recipient
	if (!(mode === "preflight" && args.length === 1) && !smoke) {
		throw new SesDeploymentError(
			"Usage: pnpm email:preflight OR pnpm email:smoke --send-to recipient@example.com",
		)
	}
	if (smoke && !isMailbox(smoke)) {
		throw new SesDeploymentError("Provide exactly one bare recipient email address.")
	}

	let config = readSesDeploymentConfig(process.env)
	// Explicit credentials, same region and message builder as the application.
	// Do not retry an ambiguous smoke send and risk a duplicate delivered email.
	let client = createSesClient(config, 1)
	try {
		await preflightSes(config, client)
		console.log(
			`SES preflight passed in ${config.region}: sender, production access and wordle-ses verified.`,
		)
		if (smoke) {
			let messageId = await smokeTestSes(config, client, smoke)
			console.log(
				`SES accepted the smoke message (MessageId: ${messageId}). Verify the inbox and Sessy delivery event.`,
			)
		}
	} finally {
		client.destroy()
	}
}

try {
	await main(process.argv.slice(2))
} catch (error) {
	console.error(error instanceof SesDeploymentError ? error.message : "SES check failed.")
	process.exitCode = 1
}
