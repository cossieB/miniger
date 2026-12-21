import { invoke } from "@tauri-apps/api/core"
import { getCurrentWindow } from "@tauri-apps/api/window"
import { CircleAlertIcon, CircleCheckIcon, CircleDashedIcon, FileVideoIcon, LoaderCircleIcon, XIcon } from "lucide-solid"
import { For, Show, createMemo, createSignal, onCleanup, onMount, type JSX } from "solid-js"
import { createStore } from "solid-js/store"
import buttons from "~/components/Buttons.module.css"
import { Choice } from "~/components/Choice"
import { PathLabel, splitPath } from "~/components/PathLabel"
import type { DropPayload } from "~/events/types"
import { destinationFor, newSources } from "~/features/transcode/jobs"
import {
    AUDIO_CHOICES, HEIGHT_CHOICES, QUALITY_CHOICES, SPEED_CHOICES,
    transcodeChoices, transcodeOptions, type TranscodeSettings
} from "~/features/settings/options"
import { DEFAULT_SETTINGS } from "~/features/settings/schema"
import { getSettings } from "~/repositories/settingsRepository"
import { errorMessage } from "~/utils/errorMessage"
import styles from "./Transcode.module.css"

type Status = "pending" | "converting" | "done" | "failed"

type Job = {
    id: number
    src: string
    dest: string
    status: Status
    error?: string
    /** each video has its own, starting from the settings */
    options: TranscodeSettings
}

const STATUS_LABELS: Record<Status, string> = {
    pending: "Waiting",
    converting: "Converting",
    done: "Done",
    failed: "Failed",
}

export default function Transcode() {
    let nextId = 0
    const [jobs, setJobs] = createStore<Job[]>([])
    // what a video added next starts with, and what the "all videos" options show
    const [defaults, setDefaults] = createStore<TranscodeSettings>(transcodeChoices(DEFAULT_SETTINGS))
    const [converting, setConverting] = createSignal(false)
    const [dragging, setDragging] = createSignal(false)
    const [run, setRun] = createSignal({ done: 0, total: 0 })

    const waiting = createMemo(() => jobs.filter(job => job.status === "pending" || job.status === "failed").length)
    const converted = createMemo(() => jobs.filter(job => job.status === "done").length)
    const failed = createMemo(() => jobs.filter(job => job.status === "failed").length)

    function addVideos(paths: string[]) {
        // the list is fixed while it is being worked through
        if (converting()) return
        const added = newSources(paths, jobs.map(job => job.src))
        if (!added.length) return
        setJobs(list => [
            ...list,
            ...added.map(src => ({
                id: ++nextId,
                src,
                dest: destinationFor(src),
                status: "pending" as const,
                options: { ...defaults },
            })),
        ])
    }

    onMount(() => {
        const window = getCurrentWindow()
        const unlisteners: (() => void)[] = []
        // registered now, so the listeners go away with the window even if setting them up is slow
        onCleanup(() => unlisteners.forEach(unlisten => unlisten()))

        const listen = async <T,>(event: string, handler: (payload: T) => void) =>
            unlisteners.push(await window.listen<T>(event, e => handler(e.payload)))
        listen<DropPayload>("tauri://drag-drop", payload => {
            setDragging(false)
            addVideos(payload.paths)
        })
        listen("tauri://drag-enter", () => setDragging(true))
        listen("tauri://drag-leave", () => setDragging(false))

        getSettings().then(settings => setDefaults(transcodeChoices(settings)))
    })

    /** Sets one option on every video that is still to be converted, and on those added after. */
    function setForAll<K extends keyof TranscodeSettings>(key: K, value: TranscodeSettings[K]) {
        setDefaults(key, value as never)
        setJobs(job => job.status === "pending" || job.status === "failed", "options", key, value as never)
    }

    function setForJob<K extends keyof TranscodeSettings>(id: number, key: K, value: TranscodeSettings[K]) {
        setJobs(job => job.id === id, "options", key, value as never)
    }

    async function convert() {
        if (converting()) return
        const queue = jobs.filter(job => job.status === "pending" || job.status === "failed").map(job => job.id)
        if (!queue.length) return
        setConverting(true)
        setRun({ done: 0, total: queue.length })
        try {
            for (const id of queue) {
                // it may have been removed while the others were converting
                const job = jobs.find(job => job.id === id)
                if (!job) {
                    setRun(r => ({ ...r, done: r.done + 1 }))
                    continue
                }
                setJobs(j => j.id === id, { status: "converting", error: undefined })
                try {
                    await invoke("transcode", { src: job.src, dest: job.dest, options: transcodeOptions(job.options) })
                    setJobs(j => j.id === id, "status", "done")
                } catch (error) {
                    setJobs(j => j.id === id, { status: "failed", error: errorMessage(error) })
                }
                setRun(r => ({ ...r, done: r.done + 1 }))
            }
        } finally {
            setConverting(false)
        }
    }

    const subtitle = () => {
        if (jobs.length === 0) return "Re-encode videos as H.264. Your originals are never changed."
        if (converting()) return `Converting ${Math.min(run().done + 1, run().total)} of ${run().total}`
        const parts = [`${jobs.length} ${jobs.length === 1 ? "video" : "videos"}`]
        if (converted()) parts.push(`${converted()} converted`)
        if (failed()) parts.push(`${failed()} failed`)
        return parts.join(" · ") + ". Drop more anywhere in this window."
    }

    return (
        <div class={styles.page} data-dragging={dragging()} oncontextmenu={e => e.preventDefault()}>
            <main class={`${styles.content} scrollable`}>
                <div class={styles.bar}>
                    <div class={`${styles.column} ${styles.barInner}`}>
                        <div>
                            <h1>Convert videos</h1>
                            <p class={styles.sub} role="status" aria-live="polite">{subtitle()}</p>
                        </div>
                        <Show when={jobs.length > 0}>
                            <div class={styles.barActions}>
                                <button class={buttons.action} disabled={converting()} onclick={() => setJobs([])}>
                                    Clear list
                                </button>
                                <button
                                    class={`${buttons.action} ${buttons.primary}`}
                                    disabled={converting() || waiting() === 0}
                                    onclick={convert}
                                >
                                    <Show when={converting()}>
                                        <LoaderCircleIcon size={16} class="animate-spin" />
                                    </Show>
                                    {converting() ? "Converting" : waiting() === 0 ? "Nothing to convert" : `${waiting() === failed() ? "Retry" : "Convert"} ${waiting()} ${waiting() === 1 ? "video" : "videos"}`}
                                </button>
                            </div>
                        </Show>
                    </div>
                    <div
                        class={styles.progress}
                        role="progressbar"
                        aria-label="Conversion progress"
                        aria-valuemin={0}
                        aria-valuemax={run().total}
                        aria-valuenow={run().done}
                        hidden={!converting()}
                    >
                        <span style={{ width: run().total ? (run().done / run().total) * 100 + "%" : "0%" }} />
                    </div>
                </div>
                <div class={styles.column}>
                    <Show
                        when={jobs.length > 0}
                        fallback={
                            <div class={styles.drop}>
                                <FileVideoIcon size={44} strokeWidth={1.5} />
                                <h2>Drop videos here</h2>
                                <p>
                                    Each one gets its own quality, speed, size and audio options, starting from your
                                    settings. The converted copy is saved next to the original.
                                </p>
                            </div>
                        }
                    >
                        <section class={styles.bulk} aria-label="Options for all videos">
                            <div class={styles.bulkText}>
                                <strong>All videos</strong>
                                <span>
                                    Starts from your settings. A change here applies to every video that hasn't been
                                    converted, and to videos you add next.
                                </span>
                            </div>
                            <OptionFields value={defaults} onChange={setForAll} />
                        </section>

                        <ul class={styles.list}>
                            <For each={jobs}>
                                {job =>
                                    <li class={styles.job} data-status={job.status}>
                                        <div class={styles.jobTop}>
                                            <span class={styles.statusIcon} aria-hidden="true">
                                                <StatusIcon status={job.status} />
                                            </span>
                                            <div class={styles.names}>
                                                <PathLabel path={job.src} />
                                                <span class={styles.dest} title={job.dest}>
                                                    Saved as {splitPath(job.dest).name}
                                                </span>
                                            </div>
                                            <span class={styles.statusText}>{STATUS_LABELS[job.status]}</span>
                                            <button
                                                class={buttons.iconButton}
                                                aria-label={`Remove ${splitPath(job.src).name}`}
                                                title="Remove from the list"
                                                disabled={job.status === "converting"}
                                                onclick={() => setJobs(list => list.filter(other => other.id !== job.id))}
                                            >
                                                <XIcon size={18} />
                                            </button>
                                        </div>
                                        <OptionFields
                                            value={job.options}
                                            disabled={job.status === "converting" || job.status === "done"}
                                            onChange={(key, value) => setForJob(job.id, key, value)}
                                        />
                                        <Show when={job.error}>
                                            <p class={styles.error} role="alert">{job.error}</p>
                                        </Show>
                                    </li>
                                }
                            </For>
                        </ul>
                    </Show>
                </div>
            </main>
        </div>
    )
}

function StatusIcon(props: { status: Status }): JSX.Element {
    return (
        <>
            <Show when={props.status === "pending"}><CircleDashedIcon size={20} /></Show>
            <Show when={props.status === "converting"}><LoaderCircleIcon size={20} class="animate-spin" /></Show>
            <Show when={props.status === "done"}><CircleCheckIcon size={20} /></Show>
            <Show when={props.status === "failed"}><CircleAlertIcon size={20} /></Show>
        </>
    )
}

/** The four encoding options, used for one video and for all of them. */
function OptionFields(props: {
    value: TranscodeSettings
    disabled?: boolean
    onChange: <K extends keyof TranscodeSettings>(key: K, value: TranscodeSettings[K]) => void
}) {
    return (
        <div class={styles.fields}>
            <label class={styles.field}>
                Quality
                <Choice
                    value={props.value.transcodeQuality}
                    options={QUALITY_CHOICES}
                    disabled={props.disabled}
                    onChange={value => props.onChange("transcodeQuality", value)}
                />
            </label>
            <label class={styles.field}>
                Speed
                <Choice
                    value={props.value.transcodeSpeed}
                    options={SPEED_CHOICES}
                    disabled={props.disabled}
                    onChange={value => props.onChange("transcodeSpeed", value)}
                />
            </label>
            <label class={styles.field}>
                Size
                <Choice
                    value={props.value.transcodeHeight}
                    options={HEIGHT_CHOICES}
                    disabled={props.disabled}
                    onChange={value => props.onChange("transcodeHeight", value)}
                />
            </label>
            <label class={styles.field}>
                Audio
                <Choice
                    value={props.value.transcodeAudio}
                    options={AUDIO_CHOICES}
                    disabled={props.disabled}
                    onChange={value => props.onChange("transcodeAudio", value)}
                />
            </label>
        </div>
    )
}
