import type { Handle } from "remix/component"

import { Document } from "#app/components/document.tsx"
import { GameTitle } from "#app/components/game-title.tsx"

export function GameNotFound(handle: Handle<{ url: URL }>) {
	return () => (
		<Document url={handle.props.url} head={<title>Remix Wordle - Game Not Found</title>}>
			<div class="mx-auto h-full max-w-sm">
				<header class="px-4">
					<GameTitle href="stats" />
				</header>

				<main>
					<div class="">
						<h2 class="">Game Not Found</h2>
						<p class="">The game you are looking for does not exist.</p>
					</div>
				</main>
			</div>
		</Document>
	)
}
