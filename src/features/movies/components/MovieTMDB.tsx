import { createAsync, query, revalidate } from "@solidjs/router"
import { TMDBClient, type TMDBMovie, type TMDBTv } from "../../tmdb/api"
import { cleanTitle } from "../../tmdb/utils/cleanTitle";
import { saveFilmMatch, toFilmMatch } from "../../tmdb/saveMatch";
import { preferences } from "~/state/preferences";
import { state } from "~/state";
import type { TMDBFilmDialog } from "~/state/dialog";
import { commands } from "~/bindings";
import { createEffect, createSignal, For, on, Suspense, type Accessor, type Setter } from "solid-js";
import styles from "./MovieTMDB.module.css"
import { MyLoader } from "~/components/MyLoader";
import { CheckIcon, XIcon } from "lucide-solid";
import type { UnwrapPromise } from "~/lib/utilityTypes";
import { downloadImage } from "~/utils/saveImg";
import { TMDB_IMG_PATH } from "~/constants";
import { getFilms } from "~/features/movies";
import { getTags } from "~/features/tags/api";
import { getActors } from "~/features/actors/api";
import { exists } from "@tauri-apps/plugin-fs";
import { appDataDir, join } from "@tauri-apps/api/path";
import { ImgSubfolder } from "~/types";

const searchFilm = query(async (title: string, isTv = false) => {
    if (!title) return { results: [] }
    const apiKey = await commands.getPassword()
    if (!apiKey) return { results: [] }
    const tmdbCient = new TMDBClient(apiKey);
    if (isTv) return tmdbCient.search(title, "tv")
    return tmdbCient.search(title, "movie")
}, "tmdbFilmSearch")

export function MovieTMDB() {
    
    const dialog = () => state.dialog.active as TMDBFilmDialog
    const [searchTerm, setSearchTerm] = createSignal(cleanTitle(dialog().data.title));
    createEffect(on(dialog, d => setSearchTerm(cleanTitle(d.data.title))))
    // const [isTv, setIsTv] = createSignal(false)
    const [isSaving, setIsSaving] = createSignal(false)
    const searchResult = createAsync(() => searchFilm(searchTerm()))
    return (
        <form class={styles.autotag}>
            <aside>
                <span>{dialog().data.path}</span>
                <button formMethod="dialog">
                    <XIcon />
                </button>
            </aside>
            <div class={styles.inputs}>
                <label>Search query</label>
                <input type="text" value={searchTerm()} onChange={e => setSearchTerm(e.currentTarget.value)} />
                {/* <label>TV</label> */}
                {/* <input type="checkbox" checked={isTv()} onChange={e => setIsTv(e.currentTarget.checked)} class="volt-switch" name="" id="" /> */}
            </div>
            <Suspense fallback={<MyLoader />}>
                <div class={styles.results}>
                    <For each={searchResult()?.results}>
                        {item =>
                            <SearchResult
                                item={item}
                                setIsSaving={setIsSaving}
                                isSaving={isSaving}
                            />
                        }
                    </For>
                </div>
            </Suspense>
        </form>
    )
}

type Props = {
    item: NonNullable<UnwrapPromise<ReturnType<typeof searchFilm>>>['results'][number]
    isSaving: Accessor<boolean>
    setIsSaving: Setter<boolean>
}

function SearchResult(props: Props) {
    const dialog = () => state.dialog.active as TMDBFilmDialog

    async function tag() {
        const apiKey = await commands.getPassword()
        if (!apiKey) return state.status.error("Add your TMDB API key first")
        props.setIsSaving(true)
        const tmdbCient = new TMDBClient(apiKey);
        // chosen in the settings
        const { autotagOverwrite: overwrite, autotagCastLimit } = preferences
        try {
            const type = 'title' in props.item ? "movie" : "tv"
            const detail = await tmdbCient.detail(props.item.id, type as any) as TMDBMovie | TMDBTv | null
            if (!detail) throw new Error("TMDB has no details for this title")
            const credits = await tmdbCient.getCredits(props.item.id, type, autotagCastLimit);
            const match = toFilmMatch(detail)
            const filmId = dialog().data.filmId

            const { actors } = await saveFilmMatch(filmId, match, credits, overwrite)

            // the pictures are fetched once the database is done: they come from the network
            const images = await join(await appDataDir(), "images")
            if (match.posterPath && (overwrite || !await exists(await join(images, ImgSubfolder.Posters, `${filmId}.webp`))))
                await downloadImage(`${TMDB_IMG_PATH}original${match.posterPath}`, filmId, ImgSubfolder.Posters)
            for (const actor of actors) {
                const photo = credits.find(credit => credit.id === actor.tmdbId)?.profile_path
                if (!photo || await exists(await join(images, ImgSubfolder.Actors, `${actor.actorId}.webp`))) continue
                await downloadImage(`${TMDB_IMG_PATH}original${photo}`, actor.actorId, ImgSubfolder.Actors)
            }
            await revalidate([getFilms.key, getTags.key, getActors.key]);
            document.querySelector<HTMLButtonElement>('button[formmethod="dialog"')?.click();
        }
        catch (error) {
            state.status.error("Error saving: " + error)
        }
        finally {
            props.setIsSaving(false)
        }
    }
    const display = () => 'title' in props.item ? { ...props.item } : {
        title: props.item.name,
        release_date: props.item.first_air_date,
        poster_path: props.item.poster_path
    }
    return (
        <div class={styles.result}>
            <img
                src={`${TMDB_IMG_PATH}original${props.item.poster_path}`}
                alt=""
                onerror={e => {
                    e.currentTarget.src = "/Question_Mark.svg"
                }}
            />
            <span>{display().title}</span>
            <span>{display().release_date}</span>
            <button
                class="button"
                disabled={props.isSaving()}
                onClick={tag}
            >
                Accept
                <CheckIcon />
            </button>
        </div>
    )
}

