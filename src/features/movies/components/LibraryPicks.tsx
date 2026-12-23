import { createAsync, useNavigate } from "@solidjs/router"
import { preferences } from "~/state/preferences"
import { getFilmSummaries } from "../api"
import { pickRandom, releasedOn } from "../utils/homePicks"
import { openFilm } from "../utils/openFilm"
import { FilmRow, type RowFilm } from "./FilmRow"

/** Chosen once when the app starts, so the random selection is the same until it is closed. */
const SESSION_SEED = Math.floor(Math.random() * 2 ** 31)
const RANDOM_COUNT = 12

export function LibraryPicks() {
    const navigate = useNavigate()
    const films = createAsync(() => getFilmSummaries(), { initialValue: [] })
    const open = (film: RowFilm) => openFilm(film, preferences.doubleClickAction, navigate)
    const withYear = <T extends { releaseDate: string | null }>(film: T) => ({ ...film, detail: film.releaseDate?.slice(0, 4) })

    return (
        <>
            <FilmRow title="Released on This Day" films={releasedOn(films.latest, new Date()).map(withYear)} onOpen={open} />
            <FilmRow title="Random Picks" films={pickRandom(films.latest, SESSION_SEED, RANDOM_COUNT).map(withYear)} onOpen={open} />
        </>
    )
}
