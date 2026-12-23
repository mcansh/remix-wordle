import { routes } from "#app/routes.ts"

export function LogoutForm() {
	return () => (
		<form method="POST" action={routes.auth.logout.action.href()}>
			<button type="submit" class="text-sm font-medium text-indigo-600">
				Log out
			</button>
		</form>
	)
}
