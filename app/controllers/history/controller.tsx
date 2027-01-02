import { redirect } from "remix/response/redirect"
import type { Controller } from "remix/router"

import { GameStatus } from "#app/generated/prisma/client.ts"
import { getReturnToQuery, requireAuth } from "#app/middleware/auth.ts"
import { gameDay, getGameById, isGameComplete } from "#app/models/game.ts"
import { loadPlayerStats } from "#app/models/stats.ts"
import { routes } from "#app/routes.ts"
import { db } from "#app/utils/db.ts"

import { HistoricalGame } from "./game.tsx"
import {
	createHistoricalGameListItem,
	HISTORICAL_GAME_SELECT,
	HistoricalGameList,
} from "./history-page.tsx"
import { GameNotFound } from "./not-found-page.tsx"

export const HISTORY_PAGE_SIZE = 50

function historyPage(url: URL) {
	let raw = url.searchParams.get("page")
	let page = raw == null ? 1 : Number(raw)
	if (!Number.isSafeInteger(page) || page < 1) return 1
	let offset = (page - 1) * HISTORY_PAGE_SIZE
	if (!Number.isSafeInteger(offset)) return 1
	return page
}

export const history = {
	middleware: [requireAuth],
	actions: {
		async index(context) {
			let auth = context.auth
			if (auth.ok === false) {
				return redirect(
					routes.auth.login.index.href(undefined, { searchParams: getReturnToQuery(context.url) }),
				)
			}

			let page = historyPage(context.url)
			let games = await db.game.findMany({
				where: { userId: auth.identity.user.id },
				orderBy: [{ day: "desc" }, { id: "desc" }],
				skip: (page - 1) * HISTORY_PAGE_SIZE,
				take: HISTORY_PAGE_SIZE + 1,
				select: HISTORICAL_GAME_SELECT,
			})
			let hasNext = games.length > HISTORY_PAGE_SIZE
			let pageGames = hasNext ? games.slice(0, HISTORY_PAGE_SIZE) : games

			let today = gameDay(new Date())

			let formattedGames = pageGames.map((game) => {
				let historicalGame = createHistoricalGameListItem(game)
				let isTodaysGame = game.day.getTime() === today.getTime()
				if (isTodaysGame && !isGameComplete(game.status)) {
					return { ...historicalGame, word: "" }
				}

				return historicalGame
			})

			return context.render(
				<HistoricalGameList
					url={context.url}
					games={formattedGames}
					page={page}
					hasPrevious={page > 1}
					hasNext={hasNext}
				/>,
			)
		},

		async game(context) {
			let auth = context.auth
			if (auth.ok === false) {
				return redirect(
					routes.auth.login.index.href(undefined, { searchParams: getReturnToQuery(context.url) }),
				)
			}

			let gameResult = await getGameById(context.params.id, auth.identity.user.id)

			if (gameResult.isErr()) {
				return context.render(<GameNotFound url={context.url} />, { status: 404 })
			}

			let game = gameResult.value

			let showModal = isGameComplete(game.status)
			let highlightGuess =
				game.status === GameStatus.WON && game.currentGuess > 0 ? game.currentGuess : null
			let stats = showModal
				? await loadPlayerStats(auth.identity.user.id, new Date(), highlightGuess)
				: null

			return context.render(
				<HistoricalGame url={context.url} game={game} showModal={showModal} stats={stats} />,
			)
		},
	},
} satisfies Controller<typeof routes.history>
