import {
	GetAccountCommand,
	GetConfigurationSetCommand,
	GetEmailIdentityCommand,
} from "@aws-sdk/client-sesv2"
import type { SESv2Client } from "@aws-sdk/client-sesv2"

import { DEFAULT_SES_CONFIGURATION_SET, readEmailConfig, resolveSesOptions } from "./config.ts"
import { createSesSendEmailCommand } from "./ses.ts"
import type { SesTransportOptions } from "./ses.ts"

export class SesDeploymentError extends Error {}

export type SesDeploymentConfig = SesTransportOptions & {
	from: string
	configurationSet: string
}

export function isMailbox(value: string) {
	// Require a single bare address, not a display name or recipient list.
	return /^[^\s@<>,;"()\\]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i.test(
		value,
	)
}

export function readSesDeploymentConfig(
	environment: Record<string, string | undefined>,
): SesDeploymentConfig {
	let config = readEmailConfig(environment)
	let options = resolveSesOptions(config)
	if (!options) {
		throw new SesDeploymentError("Set both AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY.")
	}
	if (!/^[a-z]{2}(?:-[a-z0-9]+)+-\d+$/.test(config.region.trim())) {
		throw new SesDeploymentError("AWS_REGION must be a valid SES region.")
	}
	if (!isMailbox(config.from)) {
		throw new SesDeploymentError("EMAIL_FROM must be a single email address.")
	}
	if (options.configurationSet?.trim() !== DEFAULT_SES_CONFIGURATION_SET) {
		throw new SesDeploymentError("AWS_SES_CONFIGURATION_SET must be wordle-ses for deployment.")
	}

	return { ...options, from: config.from, configurationSet: DEFAULT_SES_CONFIGURATION_SET }
}

function errorName(error: unknown) {
	return error instanceof Error ? error.name : undefined
}

async function check<T>(operation: string, run: () => Promise<T>): Promise<T> {
	try {
		return await run()
	} catch (error) {
		let reason: string
		switch (errorName(error)) {
			case "AccessDenied":
			case "AccessDeniedException":
			case "ForbiddenException":
				reason = "access denied; check SES IAM permissions"
				break
			case "InvalidClientTokenId":
			case "UnrecognizedClientException":
			case "InvalidSignatureException":
			case "SignatureDoesNotMatch":
			case "ExpiredTokenException":
				reason = "invalid or expired AWS credentials"
				break
			case "NotFoundException":
				reason = "resource not found in the configured region"
				break
			case "AbortError":
			case "TimeoutError":
				reason = "request timed out"
				break
			default:
				reason = "SES request failed; check credentials, region, connectivity and permissions"
		}
		// AWS error messages can contain addresses or other sensitive request data.
		throw new SesDeploymentError(`${operation}: ${reason}.`)
	}
}

export async function preflightSes(
	config: SesDeploymentConfig,
	client: SESv2Client,
	signal = AbortSignal.timeout(15_000),
) {
	let account = await check("GetAccount", () =>
		client.send(new GetAccountCommand({}), { abortSignal: signal }),
	)
	if (account.ProductionAccessEnabled !== true) {
		throw new SesDeploymentError("SES production access is not enabled in AWS_REGION.")
	}
	if (account.SendingEnabled !== true) {
		throw new SesDeploymentError("SES account sending is not enabled in AWS_REGION.")
	}

	// SES may verify the mailbox itself or an enclosing domain. A missing or
	// unverified identity permits fallback, but permission, credential and network errors do not.
	let domain = config.from.split("@")[1]!.toLowerCase().split(".")
	let identities = [config.from]
	for (let index = 0; index < domain.length - 1; index++) {
		identities.push(domain.slice(index).join("."))
	}
	let verified = false
	for (let identity of identities) {
		let result = await check("GetEmailIdentity", async () => {
			try {
				return await client.send(new GetEmailIdentityCommand({ EmailIdentity: identity }), {
					abortSignal: signal,
				})
			} catch (error) {
				if (errorName(error) === "NotFoundException") return undefined
				throw error
			}
		})
		if (result?.VerifiedForSendingStatus === true) {
			verified = true
			break
		}
	}
	if (!verified) {
		throw new SesDeploymentError("EMAIL_FROM has no verified SES identity in AWS_REGION.")
	}

	let configurationSet = await check("GetConfigurationSet", () =>
		client.send(new GetConfigurationSetCommand({ ConfigurationSetName: config.configurationSet }), {
			abortSignal: signal,
		}),
	)
	if (configurationSet.ConfigurationSetName !== config.configurationSet) {
		throw new SesDeploymentError("The wordle-ses configuration set could not be verified.")
	}
	if (configurationSet.SendingOptions?.SendingEnabled === false) {
		throw new SesDeploymentError("Sending is disabled for the wordle-ses configuration set.")
	}
}

// The deployment gate never calls this function. The CLI requires a separate
// smoke invocation with an explicit recipient and runs the preflight first.
export async function smokeTestSes(
	config: SesDeploymentConfig,
	client: SESv2Client,
	recipient: string,
	signal = AbortSignal.timeout(15_000),
) {
	if (!isMailbox(recipient)) {
		throw new SesDeploymentError("Provide exactly one bare recipient email address.")
	}

	let result = await check("SendEmail", () =>
		client.send(
			createSesSendEmailCommand(
				{
					from: config.from,
					to: recipient,
					subject: "Wordle SES delivery smoke test",
					text: "This is a Wordle email delivery test. No password reset was requested.",
				},
				config,
			),
			{ abortSignal: signal },
		),
	)
	if (!result.MessageId) {
		throw new SesDeploymentError("SES did not return a message ID; check delivery before retrying.")
	}
	return result.MessageId
}
