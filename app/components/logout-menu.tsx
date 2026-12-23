import { routes } from "#app/routes.ts"

const menuItemClass =
	"block w-full rounded-sm px-3 py-1.5 text-left text-sm font-medium whitespace-nowrap text-indigo-600 hover:bg-indigo-50 hover:text-indigo-700 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-indigo-500"

export function LogoutMenu() {
	return () => (
		<>
			<button
				type="button"
				popovertarget="logout-menu"
				class="text-sm font-medium text-indigo-600 [anchor-name:--logout-menu] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500"
			>
				Menu
			</button>
			<div
				id="logout-menu"
				popover="auto"
				class="inset-auto m-0 min-w-32 rounded-md border border-gray-200 bg-white p-1 shadow-lg supports-[anchor-name:--logout-menu]:top-[calc(anchor(bottom)+0.375rem)] supports-[anchor-name:--logout-menu]:right-[anchor(right)] supports-[anchor-name:--logout-menu]:left-auto supports-[anchor-name:--logout-menu]:[position-anchor:--logout-menu] supports-[anchor-name:--logout-menu]:[position-try-fallbacks:flip-block,flip-inline,flip-block_flip-inline] not-supports-[anchor-name:--logout-menu]:[:popover-open]:fixed not-supports-[anchor-name:--logout-menu]:[:popover-open]:top-18 not-supports-[anchor-name:--logout-menu]:[:popover-open]:right-4 not-supports-[anchor-name:--logout-menu]:[:popover-open]:left-auto"
			>
				<a class={menuItemClass} href={routes.stats.href()}>
					Stats
				</a>
				<form
					method="POST"
					action={routes.auth.logout.action.href()}
					class="mt-1 border-t border-gray-200 pt-1"
				>
					<button type="submit" class={menuItemClass}>
						Log out
					</button>
				</form>
			</div>
		</>
	)
}
