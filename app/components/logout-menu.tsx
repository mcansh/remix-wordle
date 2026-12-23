import { routes } from "#app/routes.ts"

export function LogoutMenu() {
	return () => (
		<>
			<button
				type="button"
				popovertarget="logout-menu"
				class="logout-menu-trigger text-sm font-medium text-indigo-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500"
			>
				Menu
			</button>
			<div id="logout-menu" popover="auto">
				<form method="POST" action={routes.auth.logout.action.href()}>
					<button type="submit">Log out</button>
				</form>
			</div>
		</>
	)
}
