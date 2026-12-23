import { ReactiveSet } from "@solid-primitives/set";
import { createAsync, useNavigate } from "@solidjs/router";
import { convertFileSrc } from "@tauri-apps/api/core";
import { commands } from "~/bindings";
import { appDataDir, join, sep } from "@tauri-apps/api/path";
import { confirm } from "@tauri-apps/plugin-dialog";
import { CopyIcon, FilmIcon, LoaderCircleIcon, RefreshCwIcon } from "lucide-solid";
import { batch, createEffect, createMemo, createResource, createSignal, For, on, onCleanup, Show } from "solid-js";
import { createStore } from "solid-js/store";
import { state } from "~/state";
import { formatBytes, secondsToTime } from "~/utils/conversions";
import { errorMessage } from "~/utils/errorMessage";
import { getSettings, MAX_DUPLICATE_THRESHOLD, setSetting } from "~/repositories/settingsRepository";
import { findDuplicateMovies, getFilms, type DuplicateScan } from "../api";
import { describeCopy, rankCopies, type Copy } from "../utils/duplicates";
import MoviesContextMenu from "./MoviesContextMenu";
import styles from "./Duplicates.module.css"

const dir = await join(await appDataDir(), "images", "thumbs")

const MAX_THRESHOLD = MAX_DUPLICATE_THRESHOLD
/** groups drawn at a time: a loose threshold on a big library can produce thousands */
const PAGE = 50

function strictness(threshold: number) {
    if (threshold <= 2) return "Near-identical only"
    if (threshold <= 7) return "Similar"
    return "Loose, expect false matches"
}

function plural(n: number, word: string) {
    return `${n.toLocaleString()} ${word}${n === 1 ? "" : "s"}`
}

export default function Duplicates() {
    // the page scans as soon as it opens, so the strictness from last time has to be known first
    const [saved] = createResource(async () => (await getSettings()).duplicateThreshold)
    return (
        <Show when={saved.state === "ready"}>
            <DuplicatesPage initialThreshold={saved()!} />
        </Show>
    )
}

function DuplicatesPage(props: { initialThreshold: number }) {
    const navigate = useNavigate()
    const films = createAsync(() => getFilms(), { initialValue: [] })
    const filmsById = createMemo(() => new Map(films().map(f => [f.filmId, f])))

    const [scan, setScan] = createSignal<DuplicateScan>()
    const [scanning, setScanning] = createSignal(false)
    const [generating, setGenerating] = createSignal(false)
    /** what the last scan used */
    const [threshold, setThreshold] = createSignal(props.initialThreshold)
    /** where the slider is while it is being dragged */
    const [sliderValue, setSliderValue] = createSignal(props.initialThreshold)
    const [shown, setShown] = createSignal(PAGE)
    const [thumbVersion, setThumbVersion] = createSignal(Date.now())
    const selected = new ReactiveSet<number>()
    const busy = () => scanning() || generating()

    // Only the newest scan may report: the profile can change, or the page be left, mid-scan.
    let run = 0
    async function runScan() {
        const id = ++run
        setScanning(true)
        try {
            const result = await findDuplicateMovies(threshold())
            if (id !== run) return
            batch(() => {
                setScan(result)
                setShown(PAGE)
                selected.clear()
            })
        } catch (error) {
            if (id === run) state.status.error(errorMessage(error))
        } finally {
            if (id === run) setScanning(false)
        }
    }
    onCleanup(() => run++)

    // scans on arrival, and again when the profile or the strictness changes
    createEffect(on([() => state.profile.activeId, threshold], () => void runScan()))

    /** Sets of copies still in the library, best copy first. Deleting a film shrinks its set. */
    const groups = createMemo(() => {
        const result = scan()
        if (!result) return []
        const byId = filmsById()
        return result.groups
            .map(group => rankCopies(group.flatMap(member => {
                const film = byId.get(member.filmId)
                return film ? [describeCopy(film, member.fileBytes)] : []
            })))
            .filter(copies => copies.length > 1)
    })
    const copies = createMemo(() => groups().flat())

    async function generateMissing() {
        const byId = filmsById()
        const videos = (scan()?.missing ?? []).flatMap(id => {
            const film = byId.get(id)
            return film ? [{ filmId: film.filmId, path: film.path }] : []
        })
        if (videos.length === 0) return
        if (videos.length >= 100 && !await confirm(`Generating ${videos.length} thumbnails might take a while. Continue?`, { kind: "warning" }))
            return
        setGenerating(true)
        state.status.progress(`Generating ${plural(videos.length, "thumbnail")}...`)
        try {
            await commands.generateThumbnails(videos)
            setThumbVersion(Date.now())
        } catch (error) {
            // e.g. ffmpeg is not installed
            state.status.error(errorMessage(error))
        } finally {
            state.status.clear()
            setGenerating(false)
        }
        await runScan()
    }

    const [contextMenu, setContextMenu] = createStore({
        isOpen: false,
        x: 0,
        y: 0,
        close() {
            setContextMenu("isOpen", false)
        },
        data: { title: "", path: "", filmId: 0 },
    })
    const getSelectedFilms = () => copies()
        .filter(c => selected.has(c.filmId))
        .map(({ filmId, title, path }) => ({ filmId, title, path }))

    return (
        <div
            class={`${styles.page} scrollable`}
            tabIndex={-1}
            onkeyup={e => {
                if (e.key === "Escape") {
                    contextMenu.close()
                    selected.clear()
                }
            }}
        >
            <header class={styles.toolbar}>
                <h1><CopyIcon /> Possible duplicates</h1>
                <label
                    class={styles.threshold}
                    title="How different two thumbnails may look and still be reported together"
                >
                    <span>Strict</span>
                    <input
                        type="range"
                        min={0}
                        max={MAX_THRESHOLD}
                        step={1}
                        value={sliderValue()}
                        disabled={busy()}
                        onInput={e => setSliderValue(e.currentTarget.valueAsNumber)}
                        onChange={e => {
                            const value = e.currentTarget.valueAsNumber
                            setThreshold(value)
                            // remembered for the next time the page is opened
                            setSetting("duplicateThreshold", value).catch(error => console.error("Could not save the threshold", error))
                        }}
                    />
                    <span>Loose</span>
                    <output>{strictness(sliderValue())}</output>
                </label>
                <button class="btn" disabled={busy()} onClick={runScan} title="Scan again">
                    <RefreshCwIcon size={16} classList={{ "animate-spin": scanning() }} /> Scan
                </button>
            </header>

            <Show when={scan()} fallback={
                <p class={styles.working}>
                    <LoaderCircleIcon class="animate-spin" /> Comparing thumbnails...
                </p>
            }>
                {result => (
                    <div class={styles.summary}>
                        <p>
                            {groups().length === 0
                                ? `No duplicates found among ${plural(result().compared, "thumbnail")}.`
                                : `${plural(groups().length, "group")} of possible duplicates among ${plural(result().compared, "thumbnail")}.`}
                            <Show when={scanning()}>
                                {" "}<LoaderCircleIcon class="animate-spin" size={14} />
                            </Show>
                        </p>
                        <Show when={groups().length > 0}>
                            <p class={styles.hint}>
                                These are guesses from how the thumbnails look. Check before deleting anything.
                            </p>
                        </Show>
                        <Show when={result().missing.length > 0}>
                            <p class={styles.note}>
                                {plural(result().missing.length, "film")} can't be checked because {result().missing.length === 1 ? "it has" : "they have"} no thumbnail yet.
                                <button class="btn" disabled={busy()} onClick={generateMissing}>
                                    Generate thumbnails
                                </button>
                            </p>
                        </Show>
                        <Show when={result().blank > 0}>
                            <p class={styles.note}>
                                {plural(result().blank, "film")} skipped: the thumbnail is a blank frame, so it says nothing about the movie.
                            </p>
                        </Show>
                        <Show when={result().unreadable > 0}>
                            <p class={styles.note}>
                                {plural(result().unreadable, "thumbnail")} could not be read.
                            </p>
                        </Show>
                    </div>
                )}
            </Show>

            <For each={groups().slice(0, shown())}>
                {(group, i) => (
                    <section class={styles.group}>
                        <h2>Group {i() + 1} <span>{plural(group.length, "film")}</span></h2>
                        <div class={styles.members}>
                            <For each={group}>
                                {(copy, j) => (
                                    <Member
                                        copy={copy}
                                        best={j() === 0}
                                        selected={selected.has(copy.filmId)}
                                        thumbVersion={thumbVersion()}
                                        onclick={e => batch(() => {
                                            const wasSelected = selected.has(copy.filmId)
                                            if (!e.ctrlKey && !e.metaKey) selected.clear()
                                            if (wasSelected && (e.ctrlKey || e.metaKey)) selected.delete(copy.filmId)
                                            else selected.add(copy.filmId)
                                        })}
                                        oncontextmenu={e => {
                                            batch(() => {
                                                if (!selected.has(copy.filmId) && !e.ctrlKey) selected.clear()
                                                selected.add(copy.filmId)
                                            })
                                            setContextMenu({
                                                isOpen: true,
                                                x: e.clientX,
                                                y: e.clientY,
                                                data: { title: copy.title, path: copy.path, filmId: copy.filmId },
                                            })
                                        }}
                                        ondblclick={() => {
                                            state.sidePanel.setFiles([{ filmId: copy.filmId, title: copy.title, path: copy.path }])
                                            navigate("/play?rowId=" + state.sidePanel.list.at(0)?.rowId)
                                        }}
                                    />
                                )}
                            </For>
                        </div>
                    </section>
                )}
            </For>
            <Show when={groups().length > shown()}>
                <button class={`btn ${styles.more}`} onClick={() => setShown(n => n + PAGE)}>
                    Show more ({groups().length - shown()} more groups)
                </button>
            </Show>

            <Show when={contextMenu.isOpen}>
                <MoviesContextMenu
                    isMainPanel
                    contextMenu={contextMenu}
                    getSelectedFilms={getSelectedFilms}
                />
            </Show>
        </div>
    )
}

type MemberProps = {
    copy: Copy
    best: boolean
    selected: boolean
    thumbVersion: number
    onclick: (e: MouseEvent) => void
    oncontextmenu: (e: MouseEvent) => void
    ondblclick: () => void
}

function Member(props: MemberProps) {
    const facts = () => [
        props.copy.width && props.copy.height ? `${props.copy.width}\u00d7${props.copy.height}` : null,
        props.copy.seconds ? secondsToTime(props.copy.seconds) : null,
        props.copy.bytes ? formatBytes(props.copy.bytes) : null,
    ].filter(Boolean).join(" \u00b7 ")

    return (
        <div
            class={styles.member}
            classList={{ [styles.selected]: props.selected }}
            tabIndex={1}
            onclick={props.onclick}
            oncontextmenu={props.oncontextmenu}
            ondblclick={props.ondblclick}
        >
            <div class={styles.thumb}>
                <FilmIcon />
                <img
                    src={convertFileSrc(`${dir}${sep()}${props.copy.filmId}.webp`) + `?n=${props.thumbVersion}`}
                    alt=""
                    loading="lazy"
                />
                <Show when={props.best}>
                    <span class={styles.badge} title="Highest resolution, then biggest file">Highest quality</span>
                </Show>
            </div>
            <div class={styles.info}>
                <span class={styles.title} title={props.copy.title}>{props.copy.title}</span>
                <span class={styles.facts}>{facts() || "No details yet"}</span>
                <span class={styles.path} title={props.copy.path}>{props.copy.path}</span>
                <Show when={props.copy.unavailable}>
                    <span class={styles.unavailable}>File not found</span>
                </Show>
            </div>
        </div>
    )
}
