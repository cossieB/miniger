import { useAction, useSubmission } from "@solidjs/router"
import { getCurrentWindow } from "@tauri-apps/api/window"
import { confirm, open } from "@tauri-apps/plugin-dialog"
import { BaseDirectory, readTextFile, writeTextFile } from "@tauri-apps/plugin-fs"
import { FolderPlusIcon, LoaderCircleIcon, ScanSearchIcon, Trash2Icon } from "lucide-solid"
import { createResource, createSignal, For, onCleanup, onMount, Show, type JSX } from "solid-js"
import { createStore } from "solid-js/store"
import { addFilesToDatabase } from "~/features/movies/api"
import { Choice } from "~/components/Choice"
import { PathLabel } from "~/components/PathLabel"
import { readWatchedFolders } from "~/features/movies/utils/readDirectories"
import { loadProfiles } from "~/features/profiles/api"
import {
    AUDIO_CHOICES, BACKUP_INTERVAL_CHOICES, BACKUP_KEEP_CHOICES, DEPTH_CHOICES, HEIGHT_CHOICES,
    CAST_LIMIT_CHOICES, DOUBLE_CLICK_CHOICES, MOVIE_COLUMNS, POSTER_SIZE_CHOICES, QUALITY_CHOICES, SPEED_CHOICES, THEME_CHOICES, TOAST_CHOICES
} from "~/features/settings/options"
import { DEFAULT_SETTINGS, getSettings, setSetting, type Settings } from "~/repositories/settingsRepository"
import { broadcastTheme } from "~/features/settings/theme"
import { state } from "~/state"
import { clearAllProgress } from "~/repositories/progressRepository"
import type { StatusEvent } from "~/events/types"
import { errorMessage } from "~/utils/errorMessage"
import buttons from "~/components/Buttons.module.css"
import styles from "./Settings.module.css"

type Note = { kind: "saved" | "error" | "info", text: string }

export function Settings() {
    const [folders, setFolders] = createStore<WatchJSON[]>([])
    const [prefs, setPrefs] = createStore<Settings>({ ...DEFAULT_SETTINGS })
    const [ready, setReady] = createSignal(false)
    const [note, setNote] = createSignal<Note | null>(null)

    // this window runs in its own webview, so it reads the profiles from the database itself
    const [profiles] = createResource(() => loadProfiles().then(() => state.profile.list), {
        initialValue: []
    })
    const scan = useAction(addFilesToDatabase)
    const scanning = useSubmission(addFilesToDatabase)

    onMount(async () => {
        const [watched, saved] = await Promise.all([readFile(), getSettings()])
        setFolders(watched)
        setPrefs(saved)
        setReady(true)
    })

    let noteTimer: ReturnType<typeof setTimeout> | undefined
    onCleanup(() => clearTimeout(noteTimer))
    function show(next: Note, forMs = 2200) {
        clearTimeout(noteTimer)
        setNote(next)
        // errors stay until the next change; everything else fades back to the default line
        if (next.kind !== "error") noteTimer = setTimeout(() => setNote(null), forMs)
    }

    /** Runs a save and tells the person how it went. */
    async function save(write: Promise<unknown>) {
        try {
            await write
            show({ kind: "saved", text: "Saved" })
        } catch (error) {
            show({ kind: "error", text: "Couldn't save: " + errorMessage(error) })
        }
    }

    function change<K extends keyof Settings>(key: K, value: Settings[K]) {
        setPrefs({ [key]: value } as Partial<Settings>)
        return save(setSetting(key, value).then(() => {
            // lets the main window pick the change up without a restart; nothing to do if it isn't there
            getCurrentWindow().emitTo("main", "settings-changed").catch(() => { })
        }))
    }

    function changeTheme(theme: Settings["theme"]) {
        broadcastTheme(theme)
        return change("theme", theme)
    }

    const saveFolders = () => save(writeFolders(folders))

    async function addFolders() {
        const picked = await open({ multiple: true, directory: true })
        if (!picked?.length) return
        const known = new Set(folders.map(folder => folder.path))
        const added = picked.filter(path => !known.has(path))
        if (!added.length) return show({ kind: "info", text: "Those folders are already in the list" })
        setFolders(list => [...list, ...added.map(path => ({ path, scanOnStart: true, profileId: state.profile.activeId }))])
        await saveFolders()
    }

    async function scanNow() {
        const files = await readWatchedFolders(folders)
        if (!files.length) return show({ kind: "info", text: "No videos found in these folders" }, 3500)
        const window = getCurrentWindow()
        window.emitTo("main", "status", { kind: "progress", message: "Scanning for new files" } satisfies StatusEvent)
        await scan(files)
        await window.emitTo("main", "update-films")
        window.close()
    }

    async function browseForPlayer() {
        const picked = await open({ multiple: false, directory: false })
        if (typeof picked === "string") await change("externalPlayer", picked)
    }

    async function clearWatchProgress() {
        const confirmed = await confirm(
            "Clear the watch progress of every video, in all profiles? This can't be undone.",
            { title: "Clear watch progress", kind: "warning" }
        )
        if (!confirmed) return
        try {
            await clearAllProgress()
            // lets the main window drop its copy; nothing to do if it isn't there
            getCurrentWindow().emitTo("main", "progress-cleared").catch(() => { })
            show({ kind: "saved", text: "Watch progress cleared" })
        } catch (error) {
            show({ kind: "error", text: "Couldn't clear watch progress: " + errorMessage(error) })
        }
    }

    function showColumn(id: string, shown: boolean) {
        const hidden = prefs.hiddenColumns.filter(hiddenId => hiddenId !== id)
        return change("hiddenColumns", shown ? hidden : [...hidden, id])
    }

    const status = () => note() ?? { kind: "idle", text: "Changes save as you make them" }

    return (
        <div oncontextmenu={e => e.preventDefault()} class={styles.page}>
            <header class={styles.header}>
                <h1>Settings</h1>
                <p class={styles.status} data-kind={status().kind} role="status" aria-live="polite">
                    {status().text}
                </p>
            </header>

            <main class={`${styles.body} scrollable`}>
                <Section
                    title="Library"
                    description="Folders to look in for new videos. Each adds to the profile you pick, and can be scanned whenever the app opens."
                >
                    <Show
                        when={folders.length > 0}
                        fallback={<p class={styles.empty}>No folders yet. Add one and its videos join your library the next time you scan.</p>}
                    >
                        <div class={styles.folderHead} aria-hidden="true">
                            <span>Folder</span>
                            <span>Profile</span>
                            <span>On startup</span>
                            <span />
                        </div>
                        <ul class={styles.folders}>
                            <For each={folders}>
                                {(folder, i) =>
                                    <li class={styles.folder}>
                                        <PathLabel path={folder.path} />
                                        <select
                                            aria-label={`Profile for ${folder.path}`}
                                            onchange={e => {
                                                setFolders(i(), "profileId", Number(e.currentTarget.value))
                                                saveFolders()
                                            }}
                                        >
                                            <For each={profiles()}>
                                                {profile =>
                                                    <option
                                                        value={profile.profileId}
                                                        selected={profile.profileId === (folder.profileId ?? state.profile.fallbackId())}
                                                    >
                                                        {profile.name}
                                                    </option>
                                                }
                                            </For>
                                        </select>
                                        <span class={styles.switchCell}>
                                            <Toggle
                                                label={`Scan ${folder.path} when the app starts`}
                                                checked={folder.scanOnStart}
                                                onChange={checked => {
                                                    setFolders(i(), "scanOnStart", checked)
                                                    saveFolders()
                                                }}
                                            />
                                        </span>
                                        <button
                                            class={buttons.iconButton}
                                            aria-label={`Remove ${folder.path}`}
                                            title="Remove folder"
                                            onclick={() => {
                                                setFolders(list => list.filter((_, j) => j !== i()))
                                                saveFolders()
                                            }}
                                        >
                                            <Trash2Icon size={18} />
                                        </button>
                                    </li>
                                }
                            </For>
                        </ul>
                    </Show>
                    <div class={styles.actions}>
                        <button class={buttons.action} disabled={scanning.pending} onclick={addFolders}>
                            <FolderPlusIcon size={16} /> Add folder
                        </button>
                        <button
                            class={`${buttons.action} ${buttons.primary}`}
                            disabled={scanning.pending || folders.length === 0}
                            onclick={scanNow}
                        >
                            <Show when={scanning.pending} fallback={<ScanSearchIcon size={16} />}>
                                <LoaderCircleIcon size={16} class="animate-spin" />
                            </Show>
                            Scan now
                        </button>
                    </div>
                </Section>

                <Show when={ready()}>
                    <Section title="Appearance" description="The colours used in every window.">
                        <fieldset class={styles.themes}>
                            <legend class="visually-hidden">Theme</legend>
                            <For each={THEME_CHOICES}>
                                {theme =>
                                    <label class={styles.theme}>
                                        <input
                                            type="radio"
                                            name="theme"
                                            value={theme.value}
                                            checked={prefs.theme === theme.value}
                                            onchange={() => changeTheme(theme.value)}
                                        />
                                        <span
                                            class={styles.swatch}
                                            style={{ "background-color": theme.swatch[0], color: theme.swatch[1] }}
                                            aria-hidden="true"
                                        />
                                        {theme.label}
                                    </label>
                                }
                            </For>
                        </fieldset>
                    </Section>

                    <Section
                        title="Scanning"
                        description="How folders are searched, whether you scan them yourself, on startup, or by dropping one in."
                    >
                        <Row label="How deep to look" hint="Subfolders below this are left alone.">
                            <Choice
                                value={prefs.scanMaxDepth}
                                options={DEPTH_CHOICES}
                                onChange={value => change("scanMaxDepth", value)}
                            />
                        </Row>
                        <Row
                            stacked
                            label="Skip these names"
                            hint={<>One pattern per line. <code>*</code> stands for any text, so <code>*sample*</code> skips every file or folder with sample in its name. Capital letters don't matter.</>}
                        >
                            <textarea
                                rows={4}
                                maxLength={5000}
                                spellcheck={false}
                                autocapitalize="off"
                                placeholder={"*sample*\nextras\n@eaDir"}
                                value={prefs.scanIgnore}
                                onchange={e => change("scanIgnore", e.currentTarget.value)}
                            />
                        </Row>
                    </Section>

                    <Section title="Poster grid" description="How titles look in the grid view.">
                        <Row label="Poster size">
                            <Choice
                                value={prefs.posterSize}
                                options={POSTER_SIZE_CHOICES}
                                onChange={value => change("posterSize", value)}
                            />
                        </Row>
                        <Row label="Show title" hint="Under each poster. Hover a poster to see its title.">
                            <Toggle checked={prefs.showTitle} onChange={checked => change("showTitle", checked)} />
                        </Row>
                        <Row label="Show rating" hint="The stars under each poster.">
                            <Toggle checked={prefs.showRating} onChange={checked => change("showRating", checked)} />
                        </Row>
                    </Section>

                    <Section title="Movie table" description="Which columns the table view shows.">
                        <fieldset class={styles.columnGroup}>
                            <legend class={styles.rowHint}>
                                Title is always shown. Resize a column by dragging the edge of its header.
                            </legend>
                            <For each={MOVIE_COLUMNS}>
                                {column =>
                                    <label class={styles.columnOption}>
                                        <Toggle
                                            checked={!prefs.hiddenColumns.includes(column.id)}
                                            disabled={column.always}
                                            onChange={checked => showColumn(column.id, checked)}
                                        />
                                        {column.label}
                                    </label>
                                }
                            </For>
                        </fieldset>
                    </Section>

                    <Section title="Playback" description="What happens when you open a title.">
                        <Row
                            label="Remember where you stopped"
                            hint="Carry a film on from where you left off when you play it again, in the player and the miniplayer. Films opened in an external player aren't remembered. Turning this off keeps what has been saved, but ignores it."
                        >
                            <Toggle checked={prefs.rememberPlaybackPosition} onChange={checked => change("rememberPlaybackPosition", checked)} />
                        </Row>
                        {/* not a Row: that is a label, and clicking its text would press the button */}
                        <div class={styles.row}>
                            <span class={styles.rowText}>
                                <span class={styles.rowLabel}>Watch progress</span>
                                <span class={styles.rowHint}>Forget where every video was stopped, in all profiles. Your videos aren't touched.</span>
                            </span>
                            <button type="button" class={buttons.action} onclick={clearWatchProgress}>
                                <Trash2Icon size={16} /> Clear
                            </button>
                        </div>
                        <Row
                            label="Double-click a title"
                            hint="In the poster grid. In the table, a double-click edits a cell instead."
                        >
                            <Choice
                                value={prefs.doubleClickAction}
                                options={DOUBLE_CLICK_CHOICES}
                                onChange={value => change("doubleClickAction", value)}
                            />
                        </Row>
                        <Row
                            stacked
                            label="External player"
                            hint="VLC, mpv, or any player that opens a playlist file. Leave it empty to use your system's default player."
                        >
                            <span class={styles.pickerRow}>
                                <input
                                    type="text"
                                    maxLength={1000}
                                    spellcheck={false}
                                    placeholder="System default player"
                                    value={prefs.externalPlayer}
                                    onchange={e => change("externalPlayer", e.currentTarget.value.trim())}
                                />
                                <button type="button" class={buttons.action} onclick={browseForPlayer}>
                                    Browse
                                </button>
                            </span>
                        </Row>
                    </Section>

                    <Section title="Autotag" description="How a film or an actor is filled in from TMDB.">
                        <Row label="Cast to import" hint="How many actors are added to a film, in the order TMDB lists them.">
                            <Choice
                                value={prefs.autotagCastLimit}
                                options={CAST_LIMIT_CHOICES}
                                onChange={value => change("autotagCastLimit", value)}
                            />
                        </Row>
                        <Row
                            label="Overwrite existing details"
                            hint="On, TMDB's details replace what a film or actor has, including a film's poster, cast and tags. Off, only what is empty is filled in. A title is still set the first time, while it is just the file name."
                        >
                            <Toggle checked={prefs.autotagOverwrite} onChange={checked => change("autotagOverwrite", checked)} />
                        </Row>
                    </Section>

                    <Section title="Startup" description="What the app does when it opens.">
                        <Row
                            label="Reopen where you left off"
                            hint="Brings back the page, view, sort order and side panel list from last time. Panel sizes always come back."
                        >
                            <Toggle checked={prefs.restoreSession} onChange={checked => change("restoreSession", checked)} />
                        </Row>
                    </Section>

                    <Section title="Notifications" description="Messages that pop up in the main window.">
                        <Row
                            label="Hide after"
                            hint="Warnings and errors always stay until you dismiss them. Anything that has gone is still listed under the bell."
                        >
                            <Choice
                                value={prefs.toastSeconds}
                                options={TOAST_CHOICES}
                                onChange={value => change("toastSeconds", value)}
                            />
                        </Row>
                    </Section>

                    <Section title="Backups" description="Copies of your library, kept in the app's data folder.">
                        <Row label="Keep" hint="Older backups are deleted to make room.">
                            <Choice
                                value={prefs.backupKeep}
                                options={BACKUP_KEEP_CHOICES}
                                onChange={value => change("backupKeep", value)}
                            />
                        </Row>
                        <Row label="Back up" hint="Nothing is copied if your library hasn't changed.">
                            <Choice
                                value={prefs.backupEveryHours}
                                options={BACKUP_INTERVAL_CHOICES}
                                onChange={value => change("backupEveryHours", value)}
                            />
                        </Row>
                    </Section>

                    <Section title="Transcoding" description="Used by Convert Videos. Converted videos are always encoded as H.264.">
                        <Row label="Quality" hint="Higher quality makes bigger files.">
                            <Choice
                                value={prefs.transcodeQuality}
                                options={QUALITY_CHOICES}
                                onChange={value => change("transcodeQuality", value)}
                            />
                        </Row>
                        <Row label="Speed" hint="Slower encoding makes smaller files at the same quality.">
                            <Choice
                                value={prefs.transcodeSpeed}
                                options={SPEED_CHOICES}
                                onChange={value => change("transcodeSpeed", value)}
                            />
                        </Row>
                        <Row label="Size" hint="Taller videos are shrunk to fit. Smaller ones are never enlarged.">
                            <Choice
                                value={prefs.transcodeHeight}
                                options={HEIGHT_CHOICES}
                                onChange={value => change("transcodeHeight", value)}
                            />
                        </Row>
                        <Row label="Audio" hint="Convert it if a video has no sound after converting.">
                            <Choice
                                value={prefs.transcodeAudio}
                                options={AUDIO_CHOICES}
                                onChange={value => change("transcodeAudio", value)}
                            />
                        </Row>
                    </Section>
                </Show>
            </main>
        </div>
    )
}

function Section(props: { title: string, description: string, children: JSX.Element }) {
    return (
        <section class={styles.section}>
            <div class={styles.sectionHead}>
                <h2>{props.title}</h2>
                <p>{props.description}</p>
            </div>
            <div class={styles.rows}>{props.children}</div>
        </section>
    )
}

/** A label, what it does, and its control. The whole row is the label, so clicking it focuses the control. */
function Row(props: { label: string, hint?: JSX.Element, stacked?: boolean, children: JSX.Element }) {
    return (
        <label class={styles.row} classList={{ [styles.stacked]: props.stacked }}>
            <span class={styles.rowText}>
                <span class={styles.rowLabel}>{props.label}</span>
                <Show when={props.hint}>
                    <span class={styles.rowHint}>{props.hint}</span>
                </Show>
            </span>
            {props.children}
        </label>
    )
}

function Toggle(props: { checked: boolean, onChange: (checked: boolean) => void, label?: string, disabled?: boolean }) {
    return (
        <input
            type="checkbox"
            role="switch"
            class="volt-switch"
            aria-label={props.label}
            disabled={props.disabled}
            checked={props.checked}
            onchange={e => props.onChange(e.currentTarget.checked)}
        />
    )
}

let writing: Promise<unknown> = Promise.resolve()

/** Saves go one after another, so a quick second change can't be overwritten by a slower first one. */
function writeFolders(list: WatchJSON[]) {
    const folders = list.map(x => ({ ...x, profileId: x.profileId ?? state.profile.fallbackId() }))
    const write = writing.then(() => writeTextFile("watch.json", JSON.stringify(folders), {
        baseDir: BaseDirectory.AppData
    }))
    writing = write.catch(() => { })
    return write
}

async function readFile() {
    try {
        const text = await readTextFile("watch.json", {
            baseDir: BaseDirectory.AppData
        })
        return JSON.parse(text) as WatchJSON[]
    }
    catch (error) {
        return []
    }
}

export type WatchJSON = {
    path: string
    scanOnStart: boolean
    /** Profile the folder's files are added to. Folders saved before profiles existed have none. */
    profileId?: number
}
