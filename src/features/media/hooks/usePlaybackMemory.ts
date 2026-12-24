import { createEffect, on, onCleanup } from "solid-js"
import { clearProgress, getProgress, saveProgress, type Progress } from "~/repositories/progressRepository"
import { state } from "~/state"
import { preferences } from "~/state/preferences"
import { formatTime, progressAction, resumeAt, SAVE_EVERY_MS } from "../utils/resume"

type Position = { filmId: number, position: number, duration: number }

const active = new Set<{ flush: () => Promise<void>, forget: () => void }>()

/** Saves where every film that is playing has got to. For when the window is about to close. */
export function flushPlaybackMemory() {
    return Promise.all([...active].map(memory => memory.flush()))
}

/** Drops the positions held for the films that are playing. For when the saved ones have been cleared. */
export function forgetPlaybackMemory() {
    active.forEach(memory => memory.forget())
}

/**
 * Remembers where a film was stopped and carries on from there the next time it is played. One for
 * each player; `filmId` is the film it is playing, which is `undefined` for a file that isn't in
 * the library. What it needs from the `<video>` is passed to the handlers it returns.
 *
 * It saves every few seconds while playing, when paused, when another film is chosen, when the
 * player goes away, and when `flushPlaybackMemory` is called. It restores when the video can play,
 * before it starts.
 */
export function createPlaybackMemory(filmId: () => number | undefined) {
    // the last position seen for the film that is playing
    let known: Position | undefined
    // the film whose saved position has been looked at (or put back), so that it happens only once
    let restoredFor: number | undefined
    // the film that is being followed: set once its saved position has been put back
    let tracking: number | undefined
    // the saved position of the current film, asked for as soon as the film is known
    let saved: Promise<Progress | undefined> | undefined
    // a film that has been watched to the end isn't followed until it is played again
    let finished = false
    let lastWrite = 0

    const enabled = () => preferences.rememberPlaybackPosition

    /** Writes a position down, or forgets it if the film is barely started or finished. */
    function persist(position: Position | undefined) {
        if (!position || !enabled()) return Promise.resolve()
        lastWrite = Date.now()
        const action = progressAction(position.position, position.duration)
        if (action === "ignore") return Promise.resolve()
        const write = action === "save"
            ? saveProgress(position.filmId, position.position, position.duration)
            : clearProgress(position.filmId)
        // a failing save mustn't stop the film
        return write.catch(error => console.error("Could not save the playback position", error))
    }

    // a new film: write down where the last one got to, and ask for where this one was left
    createEffect(on(filmId, id => {
        const previous = known
        known = undefined
        tracking = undefined
        restoredFor = undefined
        finished = false
        void persist(previous)
        saved = id !== undefined && enabled()
            ? getProgress(id).catch(() => undefined)
            : undefined
    }))

    async function onCanPlay(video: HTMLVideoElement) {
        const id = filmId()
        // `canplay` comes again after every seek and every stall
        if (id === undefined || restoredFor === id) return
        restoredFor = id
        finished = false
        if (enabled()) {
            const progress = await (saved ?? getProgress(id).catch(() => undefined))
            const at = filmId() === id ? resumeAt(progress, video.duration) : undefined
            if (at !== undefined) {
                video.currentTime = at
                state.status.info(`Resuming at ${formatTime(at)}`)
            }
        }
        if (filmId() !== id) return
        // until now the video was at the start, which must not be taken for where it was stopped
        lastWrite = Date.now()
        tracking = id
    }

    function onTimeUpdate(video: HTMLVideoElement) {
        const id = filmId()
        if (!enabled() || id === undefined || tracking !== id || finished) return
        // while it is moving to a position, the time isn't a position it has been at
        if (video.seeking || !(video.duration > 0)) return
        known = { filmId: id, position: video.currentTime, duration: video.duration }
        if (Date.now() - lastWrite >= SAVE_EVERY_MS) void persist(known)
    }

    function onPause(video: HTMLVideoElement) {
        onTimeUpdate(video)
        void persist(known)
    }

    /** Watched to the end: nothing to carry on from. */
    function onEnded() {
        const id = filmId()
        finished = true
        known = undefined
        if (id !== undefined && enabled())
            clearProgress(id).catch(error => console.error("Could not save the playback position", error))
    }

    /** Playing again after the end: follow it again. */
    function onPlaying() {
        finished = false
    }

    const memory = {
        onCanPlay,
        onTimeUpdate,
        onPause,
        onEnded,
        onPlaying,
        flush: () => persist(known),
        forget: () => {
            known = undefined
            saved = undefined
            // a film that is still playing is followed again, after the usual wait
            lastWrite = Date.now()
        },
    }
    active.add(memory)
    onCleanup(() => {
        active.delete(memory)
        void memory.flush()
    })
    return memory
}
