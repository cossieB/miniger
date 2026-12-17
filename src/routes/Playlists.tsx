import { A, createAsync, useAction } from "@solidjs/router"
import { confirm } from "@tauri-apps/plugin-dialog"
import { createMemo, For, Show } from "solid-js"
import { deletePlaylist, getPlaylists } from "~/features/playlists/api"
import { getFilms } from "~/features/movies"
import { Movies } from "./Movies"
import styles from "./Search.module.css"

export function PlaylistMovies(props: { id: number }) {
    const playlists = createAsync(() => getPlaylists())
    const playlist = createMemo(() => playlists.latest?.find(p => p.playlistId === props.id))
    return (
        <Show
            when={!playlists.latest || playlist()}
            fallback={<p class={styles.container}>This playlist no longer exists. <A href="/playlists">See all playlists</A></p>}
        >
            {/* getFilms is called synchronously so that edits to films still refresh the list */}
            <Movies fetcher={() => {
                const p = playlist()
                return p ? getFilms(p.criteria) : Promise.resolve(undefined)
            }} />
        </Show>
    )
}

export function Playlists() {
    const playlists = createAsync(() => getPlaylists(), { initialValue: [] })
    const remove = useAction(deletePlaylist)
    return (
        <div class={`scrollable ${styles.container}`}>
            <h1 class={styles.title}>Auto playlists</h1>
            <p><A class={styles.actionButton} href="/search">New playlist</A></p>
            <ul class={styles.playlists}>
                <For each={playlists()} fallback={<li>No playlists yet. Choose some criteria and save them as a playlist.</li>}>
                    {p => <li>
                        <A href={`/movies/playlists/${p.playlistId}`}>{p.name}</A>
                        <A class={styles.actionButton} href={`/search?playlist=${p.playlistId}`}>Edit</A>
                        <button class={styles.actionButton} onClick={async () => {
                            if (await confirm(`Delete the playlist "${p.name}"? No files are removed.`, { kind: "warning" }))
                                await remove(p.playlistId)
                        }}>Delete</button>
                    </li>}
                </For>
            </ul>
        </div>
    )
}
