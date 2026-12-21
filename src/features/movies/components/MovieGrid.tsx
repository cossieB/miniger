import { useNavigate } from '@solidjs/router';
import { type VirtualItem } from '@tanstack/solid-virtual';
import { convertFileSrc } from '@tauri-apps/api/core';
import { appDataDir, join, sep } from '@tauri-apps/api/path';
import { FilmIcon } from 'lucide-solid';
import { batch, createMemo, For, Show, type Accessor } from 'solid-js';
import { BOTTOM_BAR_HEIGHT, TOP_BAR_HEIGHT } from '~/constants';
import { useGetThumbnails } from '~/features/movies/hooks/useGenerateThumbnails';
import { useMovieGridContext } from '~/features/movies/hooks/useMovieGridContext';
import { state } from '~/state';
import MoviesContextMenu from './MoviesContextMenu';
import styles from "./MovieGrid.module.css"
import { Nothing } from '~/components/Nothing';
import { useMovieDataContext } from '../hooks/useMovieDataContext';
import { useRemoveFilms } from '../hooks/useRemoveFilms';
import { deleteShortcut } from '../utils/deleteShortcut';
import { openFilm } from '../utils/openFilm';
import { preferences } from '~/state/preferences';

const dir = await join(await appDataDir(), "images", "thumbs")

export function MovieGrid() {
    const { addThumbnail, cacheBuster } = useGetThumbnails()
    const { setParentRef, rowVirtualizer, selections, contextMenu } = useMovieGridContext()
    const { data } = useMovieDataContext()
    const { removeFromDatabase, moveToTrash } = useRemoveFilms()
    const selectedFilms = () => Array.from(selections).map(i => data()[i]).filter(film => film !== undefined)
    return (
        <div
            ref={elem => {
                setParentRef(elem);
            }}
            id='mg'
            class={`grid-container scrollable ${styles.container}`}
            tabIndex={-1}
            style={{
                height: (state.windowDimensions.height - TOP_BAR_HEIGHT - BOTTOM_BAR_HEIGHT) + "px",
            }}
            onkeydown={async e => {
                if (e.repeat) return
                if (e.key === "a" && e.ctrlKey) {
                    return batch(() => {
                        for (let i = 0; i < data().length; i++) {
                            selections.add(i)
                        }
                    })
                }
                if (e.key === "Escape") {
                    contextMenu.close()
                    selections.clear();
                    return
                }
                // Delete removes from the database, Shift + Delete moves the files to the trash
                const remove = deleteShortcut(e)
                if (remove) {
                    e.preventDefault()
                    await (remove === "trash" ? moveToTrash : removeFromDatabase)(selectedFilms())
                }
            }}
        >
            <Show when={data().length > 0}
                fallback={<Nothing />}
            >
                {/* Absolute sizer canvas providing the fake scroll height */}
                <div
                    style={{
                        height: `${rowVirtualizer().getTotalSize()}px`,
                    }}
                >

                    <For each={rowVirtualizer().getVirtualItems()}>
                        {virtualRow =>
                            <Row
                                virtualRow={virtualRow}
                                addThumbnail={addThumbnail}
                                cacheBuster={cacheBuster}
                            />
                        }
                    </For>
                </div>
            </Show>
            <Show when={contextMenu.isOpen}>
                <MoviesContextMenu
                    contextMenu={contextMenu}
                    isMainPanel
                    getSelectedFilms={selectedFilms}
                />
            </Show>
        </div>
    )
}

type P = {
    virtualRow: VirtualItem
    cacheBuster: Accessor<number>
    addThumbnail: (video: {
        filmId: number
        path: string
    }) => void
}

function Row(props: P) {
    const navigate = useNavigate()
    const { columns, cellWidth, setContextMenu, selections } = useMovieGridContext()
    const { data } = useMovieDataContext()
    const startIdx = createMemo(() => props.virtualRow.index * columns());
    const rowItems = createMemo(() => (data().slice(startIdx(), startIdx() + columns())));
    const j = (i: number) => props.virtualRow.index * columns() + i

    return (
        <div
            data-index={props.virtualRow.index}
            // ref={props.rowVirtualizer.measureElement}
            style={{
                transform: `translateY(${props.virtualRow.start}px)`,
                height: props.virtualRow.size + "px"
            }}
            class={styles.row}
        >
            <For each={rowItems()}>

                {(film, i) => (
                    <div
                        class={styles.movieCard}
                        title={film.title}
                        style={{
                            width: cellWidth() + "px",
                            "view-transition-name": `--movieCard${film.filmId}`
                        }}
                        tabIndex={1}
                        classList={{ [styles.selected]: selections.has(j(i())) }}
                        oncontextmenu={(e) => {
                            batch(() => {
                                if (!selections.has(j(i())) && !e.ctrlKey) {
                                    selections.clear();
                                }
                                selections.add(j(i()));
                            })
                            setContextMenu({
                                isOpen: true,
                                data: film,
                                x: e.clientX,
                                y: e.clientY,
                            })
                        }}
                        onclick={(e) => {
                            batch(() => {
                                if (e.shiftKey) {
                                    const num = Array.from(selections).at(-1) ?? 0;
                                    const [start, end] = [Math.min(num, j(i())), Math.max(num, j(i()))]
                                    for (let idx = start; idx <= end; idx++)
                                        selections.add(idx)
                                    return;
                                }
                                if (!e.ctrlKey)
                                    selections.clear()
                                if (selections.has(j(i())))
                                    selections.delete(j(i()))
                                else
                                    selections.add(j(i()))
                            })
                        }}
                        ondblclick={() => openFilm(film, preferences.doubleClickAction, navigate)}
                    >
                        <div class={styles.imgWrapper}>
                            <FilmIcon />
                            <img
                                // the title is the name of the poster when it isn't shown below it
                                alt={preferences.showTitle ? "" : film.title}
                                src={convertFileSrc(`${dir}${sep()}${film.filmId}.webp`) + `?n=${props.cacheBuster()}`}
                                onerror={() => {
                                    props.addThumbnail({ filmId: film.filmId, path: film.path })
                                }}
                                loading='lazy'
                            />
                        </div>
                        <Show when={preferences.showTitle || preferences.showRating}>
                            <div class={styles.text}>
                                <Show when={preferences.showTitle}>
                                    <span>{film.title}</span>
                                </Show>
                                <Show when={preferences.showRating}>
                                    <span aria-label={film.rating ? `Rated ${film.rating} of 5` : "Not rated"}>
                                        {"★".repeat(film.rating ?? 0)}
                                        {"☆".repeat(5 - (film.rating ?? 0))}
                                    </span>
                                </Show>
                            </div>
                        </Show>
                    </div>
                )}
            </For>

        </div>
    );
}

