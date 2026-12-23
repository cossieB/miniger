import { convertFileSrc } from "@tauri-apps/api/core"
import { appDataDir, join, sep } from "@tauri-apps/api/path"
import { ChevronLeftIcon, ChevronRightIcon, FilmIcon } from "lucide-solid"
import { createEffect, createSignal, createUniqueId, For, onCleanup, Show } from "solid-js"
import type { PlaylistFile } from "~/state"
import { useGetThumbnails } from "../hooks/useGenerateThumbnails"
import styles from "./FilmRow.module.css"

const dir = await join(await appDataDir(), "images", "thumbs")

export type RowFilm = PlaylistFile & {
    filmId: number
    /** a second line under the title */
    detail?: string
    /** how far through it is, from 0 to 1 */
    progress?: number
}

/** A titled row of films on the home page. Nothing is shown when there are none. */
export function FilmRow(props: { title: string, films: RowFilm[], onOpen: (film: RowFilm) => void }) {
    const id = createUniqueId()
    const { addThumbnail, cacheBuster } = useGetThumbnails()

    let list: HTMLUListElement | undefined
    // which ways there is more to scroll to
    const [more, setMore] = createSignal({ back: false, forward: false })
    function measure() {
        if (!list) return
        setMore({
            back: list.scrollLeft > 1,
            forward: list.scrollLeft + list.clientWidth < list.scrollWidth - 1,
        })
    }
    const observer = new ResizeObserver(measure)
    onCleanup(() => observer.disconnect())
    // the row's width can't say when films are added or removed, so look again when they are
    createEffect(() => {
        props.films.length
        queueMicrotask(measure)
    })
    /** Moves by most of a screenful, so the last film seen stays in view. */
    const scroll = (direction: 1 | -1) =>
        list?.scrollBy({ left: direction * list.clientWidth * 0.8, behavior: "smooth" })

    return (
        <Show when={props.films.length > 0}>
            <section class={styles.section} aria-labelledby={id}>
                <header class={styles.header}>
                    <h2 id={id}>{props.title}</h2>
                    <Show when={more().back || more().forward}>
                        <div class={styles.arrows}>
                            <button aria-label={`Scroll ${props.title} back`} disabled={!more().back} onclick={() => scroll(-1)}>
                                <ChevronLeftIcon />
                            </button>
                            <button aria-label={`Scroll ${props.title} forward`} disabled={!more().forward} onclick={() => scroll(1)}>
                                <ChevronRightIcon />
                            </button>
                        </div>
                    </Show>
                </header>
                <ul
                    class={`${styles.list} scrollable`}
                    onscroll={measure}
                    ref={element => {
                        list = element
                        observer.observe(element)
                    }}
                >
                    <For each={props.films}>
                        {film =>
                            <li>
                                <button class={styles.card} title={film.title} onclick={() => props.onOpen(film)}>
                                    <span class={styles.poster}>
                                        <FilmIcon />
                                        <img
                                            alt=""
                                            src={convertFileSrc(`${dir}${sep()}${film.filmId}.webp`) + `?n=${cacheBuster()}`}
                                            onload={e => e.currentTarget.style.display = ""}
                                            onerror={e => {
                                                e.currentTarget.style.display = "none"
                                                addThumbnail({ filmId: film.filmId, path: film.path })
                                            }}
                                        />
                                        <Show when={film.progress !== undefined}>
                                            <span class={`${styles.progress} dark-stage`}>
                                                <span style={{ width: `${Math.min(100, film.progress! * 100)}%` }} />
                                            </span>
                                        </Show>
                                    </span>
                                    <span class={styles.title}>{film.title}</span>
                                    <span class={styles.detail}>{film.detail}</span>
                                </button>
                            </li>
                        }
                    </For>
                </ul>
            </section>
        </Show>
    )
}
