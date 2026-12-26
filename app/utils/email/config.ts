import type { SesTransportOptions } from "./ses.ts"

export const DEFAULT_SES_REGION = "us-east-1"
export const DEFAULT_SES_CONFIGURATION_SET = "wordle-ses"
export const DEFAULT_EMAIL_FROM = "wordle@mcan.sh"

export type EmailTransportConfig = {
	nodeEnv: string
	region: string
	accessKeyId?: string
	secretAccessKey?: string
	configurationSet?: string
	replyTo?: string
}

export function readEmailConfig(environment: Record<string, string | undefined>) {
	return {
		nodeEnv: environment.NODE_ENV ?? "development",
		region: environment.AWS_REGION ?? DEFAULT_SES_REGION,
		accessKeyId: environment.AWS_ACCESS_KEY_ID,
		secretAccessKey: environment.AWS_SECRET_ACCESS_KEY,
		configurationSet: environment.AWS_SES_CONFIGURATION_SET ?? DEFAULT_SES_CONFIGURATION_SET,
		replyTo: environment.EMAIL_REPLY_TO,
		from: environment.EMAIL_FROM ?? DEFAULT_EMAIL_FROM,
	}
}

export function resolveSesOptions(config: EmailTransportConfig): SesTransportOptions | undefined {
	let accessKeyId = config.accessKeyId?.trim()
	let secretAccessKey = config.secretAccessKey?.trim()
	if (!accessKeyId || !secretAccessKey) return undefined

	return {
		region: config.region.trim() || DEFAULT_SES_REGION,
		accessKeyId,
		secretAccessKey,
		configurationSet: config.configurationSet,
		replyTo: config.replyTo,
	}
}
