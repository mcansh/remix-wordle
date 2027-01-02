import { defineRailway, project, service } from "railway/iac"

export const partial = "web"

export default defineRailway((ctx) => {
	if (
		ctx.projectId !== "e09214e7-e388-40d6-8650-c6d0fd37afac" ||
		ctx.projectName !== "remix-wordle" ||
		ctx.environmentId !== "11e1b6d0-a87e-4076-b91b-1ba727af8e90" ||
		ctx.environment !== "production"
	) {
		throw new Error("Link Railway CLI to remix-wordle / production before planning.")
	}

	return project(ctx.projectName, {
		variables: { managed: false },
		resources: [
			service("web", {
				build: { builder: "RAILPACK", buildCommand: "pnpm build" },
				deploy: {
					preDeployCommand: ["sh scripts/migrate-deploy.sh"],
					startCommand: "pnpm start",
					healthcheckPath: "/health",
					restartPolicyType: "ON_FAILURE",
					restartPolicyMaxRetries: 3,
					sleepApplication: true,
				},
			}),
		],
	})
})
