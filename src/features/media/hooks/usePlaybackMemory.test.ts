import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, createSignal } from "solid-js";

const repo = vi.hoisted(() => ({
    getProgress: vi.fn(),
    saveProgress: vi.fn(),
    clearProgress: vi.fn(),
}))
vi.mock("~/repositories/progressRepository", () => repo)

const { createPlaybackMemory, flushPlaybackMemory } = await import("./usePlaybackMemory")
const { state } = await import("~/state")
const { setPreferences } = await import("~/state/preferences")

/** Just enough of a <video> for the memory to read. */
function fakeVideo(init: Partial<{ currentTime: number, duration: number, seeking: boolean }> = {}) {
    // `seeking` can't be set on a real video; the test needs to
    return { currentTime: 0, duration: 7200, seeking: false, ...init } as unknown as HTMLVideoElement & { seeking: boolean }
}

/** A player showing a film; `show` changes the film, `dispose` closes the player. */
function player(initial: number | undefined) {
    return createRoot(dispose => {
        const [filmId, show] = createSignal(initial)
        const memory = createPlaybackMemory(filmId)
        return { memory, show, dispose }
    })
}

const toasts = () => state.status.items.map(n => n.message)

describe("remembering where a film was stopped", () => {
    beforeEach(() => {
        vi.useFakeTimers()
        vi.setSystemTime(new Date("2026-01-01T12:00:00Z"))
        repo.getProgress.mockReset().mockResolvedValue(undefined)
        repo.saveProgress.mockReset().mockResolvedValue(undefined)
        repo.clearProgress.mockReset().mockResolvedValue(undefined)
        setPreferences({ rememberPlaybackPosition: true })
        state.status.dismissAll()
    })
    afterEach(() => {
        vi.useRealTimers()
    })

    describe("carrying on", () => {
        it("goes to the saved position before the film starts, and says so", async () => {
            repo.getProgress.mockResolvedValue({ position: 1800, duration: 7200 })
            const { memory, dispose } = player(7)
            const video = fakeVideo()
            await memory.onCanPlay(video)
            expect(repo.getProgress).toHaveBeenCalledWith(7)
            expect(video.currentTime).toBe(1800)
            expect(toasts()).toContain("Resuming at 30:00")
            dispose()
        })

        it("does it once, not again after every seek or stall", async () => {
            repo.getProgress.mockResolvedValue({ position: 1800, duration: 7200 })
            const { memory, dispose } = player(7)
            const video = fakeVideo()
            await memory.onCanPlay(video)
            video.currentTime = 3000 // the person seeks
            await memory.onCanPlay(video)
            expect(video.currentTime).toBe(3000)
            expect(repo.getProgress).toHaveBeenCalledTimes(1)
            dispose()
        })

        it("starts at the beginning when nothing was saved", async () => {
            const { memory, dispose } = player(7)
            const video = fakeVideo()
            await memory.onCanPlay(video)
            expect(video.currentTime).toBe(0)
            expect(toasts()).toEqual([])
            dispose()
        })

        it("starts at the beginning for a file that has been replaced, or a film that was finished", async () => {
            repo.getProgress.mockResolvedValue({ position: 1800, duration: 3600 })
            const first = player(7)
            const replaced = fakeVideo({ duration: 7200 })
            await first.memory.onCanPlay(replaced)
            expect(replaced.currentTime).toBe(0)
            first.dispose()

            repo.getProgress.mockResolvedValue({ position: 7150, duration: 7200 })
            const second = player(8)
            const finished = fakeVideo()
            await second.memory.onCanPlay(finished)
            expect(finished.currentTime).toBe(0)
            second.dispose()
        })

        it("starts at the beginning when the saved position can't be read", async () => {
            repo.getProgress.mockRejectedValue(new Error("database is locked"))
            const { memory, dispose } = player(7)
            const video = fakeVideo()
            await expect(memory.onCanPlay(video)).resolves.toBeUndefined()
            expect(video.currentTime).toBe(0)
            dispose()
        })

        it("does nothing for a file that isn't in the library", async () => {
            const { memory, dispose } = player(undefined)
            const video = fakeVideo()
            await memory.onCanPlay(video)
            video.currentTime = 600
            memory.onTimeUpdate(video)
            memory.onPause(video)
            expect(repo.getProgress).not.toHaveBeenCalled()
            expect(repo.saveProgress).not.toHaveBeenCalled()
            expect(repo.clearProgress).not.toHaveBeenCalled()
            dispose()
        })
    })

    describe("saving", () => {
        async function playing(filmId = 7) {
            const p = player(filmId)
            const video = fakeVideo()
            await p.memory.onCanPlay(video)
            return { ...p, video }
        }

        it("saves every ten seconds while playing, not on every update", async () => {
            const { memory, video, dispose } = await playing()
            video.currentTime = 100
            memory.onTimeUpdate(video)
            vi.advanceTimersByTime(9_000)
            video.currentTime = 109
            memory.onTimeUpdate(video)
            expect(repo.saveProgress).not.toHaveBeenCalled()
            vi.advanceTimersByTime(1_000)
            video.currentTime = 110
            memory.onTimeUpdate(video)
            expect(repo.saveProgress).toHaveBeenCalledTimes(1)
            expect(repo.saveProgress).toHaveBeenCalledWith(7, 110, 7200)
            vi.advanceTimersByTime(4_000)
            video.currentTime = 114
            memory.onTimeUpdate(video)
            expect(repo.saveProgress).toHaveBeenCalledTimes(1)
            dispose()
        })

        it("saves when paused", async () => {
            const { memory, video, dispose } = await playing()
            video.currentTime = 2500
            memory.onPause(video)
            expect(repo.saveProgress).toHaveBeenCalledWith(7, 2500, 7200)
            dispose()
        })

        it("forgets the position when paused back at the very start", async () => {
            const { memory, video, dispose } = await playing()
            video.currentTime = 2
            memory.onPause(video)
            expect(repo.clearProgress).toHaveBeenCalledWith(7)
            expect(repo.saveProgress).not.toHaveBeenCalled()
            dispose()
        })

        it("does not take the start of the video for where it was stopped while it is still moving to the saved position", async () => {
            repo.getProgress.mockResolvedValue({ position: 1800, duration: 7200 })
            const p = player(7)
            const video = fakeVideo()
            // the canplay handler hasn't finished: the video reports the start
            const restoring = p.memory.onCanPlay(video)
            p.memory.onTimeUpdate(video)
            p.memory.onPause(video)
            await restoring
            // and it is seeking, so what it reports isn't a position yet
            video.currentTime = 0
            video.seeking = true
            p.memory.onTimeUpdate(video)
            p.memory.onPause(video)
            expect(repo.saveProgress).not.toHaveBeenCalled()
            expect(repo.clearProgress).not.toHaveBeenCalled()
            p.dispose()
        })

        it("does not save for ten seconds after carrying on, whatever the first update says", async () => {
            repo.getProgress.mockResolvedValue({ position: 1800, duration: 7200 })
            const p = player(7)
            const video = fakeVideo()
            await p.memory.onCanPlay(video)
            p.memory.onTimeUpdate(video)
            expect(repo.saveProgress).not.toHaveBeenCalled()
            expect(repo.clearProgress).not.toHaveBeenCalled()
            p.dispose()
        })

        it("forgets the position at the end, and stays quiet until it is played again", async () => {
            const { memory, video, dispose } = await playing()
            video.currentTime = 7199
            memory.onTimeUpdate(video)
            memory.onEnded()
            memory.onPause(video)
            expect(repo.clearProgress).toHaveBeenCalledTimes(1)
            expect(repo.clearProgress).toHaveBeenCalledWith(7)
            vi.advanceTimersByTime(60_000)
            memory.onTimeUpdate(video)
            expect(repo.saveProgress).not.toHaveBeenCalled()

            // played again from the start
            memory.onPlaying()
            video.currentTime = 300
            vi.advanceTimersByTime(10_000)
            memory.onTimeUpdate(video)
            expect(repo.saveProgress).toHaveBeenCalledWith(7, 300, 7200)
            dispose()
        })

        it("does not stop the film when saving fails", async () => {
            const error = vi.spyOn(console, "error").mockImplementation(() => { })
            repo.saveProgress.mockRejectedValue(new Error("disk full"))
            const { memory, video, dispose } = await playing()
            video.currentTime = 2500
            expect(() => memory.onPause(video)).not.toThrow()
            await vi.runAllTimersAsync()
            expect(error).toHaveBeenCalled()
            error.mockRestore()
            dispose()
        })
    })

    describe("leaving a film", () => {
        it("saves where the last film got to when another is chosen, and follows the new one from its own start", async () => {
            const p = player(1)
            const video = fakeVideo()
            await p.memory.onCanPlay(video)
            video.currentTime = 2000
            p.memory.onTimeUpdate(video)
            p.show(2)
            expect(repo.saveProgress).toHaveBeenCalledWith(1, 2000, 7200)
            expect(repo.getProgress).toHaveBeenLastCalledWith(2)

            // the new film starts at the start; that must not be saved as film 1's, or film 2's
            video.currentTime = 0
            p.memory.onTimeUpdate(video)
            p.memory.onPause(video)
            expect(repo.saveProgress).toHaveBeenCalledTimes(1)
            expect(repo.clearProgress).not.toHaveBeenCalled()
            p.dispose()
        })

        it("saves when the player goes away", async () => {
            const p = player(1)
            const video = fakeVideo()
            await p.memory.onCanPlay(video)
            video.currentTime = 2000
            p.memory.onTimeUpdate(video)
            p.dispose()
            expect(repo.saveProgress).toHaveBeenCalledWith(1, 2000, 7200)
        })

        it("saves every player that is playing when the window is about to close", async () => {
            const a = player(1)
            const b = player(2)
            const videoA = fakeVideo()
            const videoB = fakeVideo()
            await a.memory.onCanPlay(videoA)
            await b.memory.onCanPlay(videoB)
            videoA.currentTime = 1000
            videoB.currentTime = 3000
            a.memory.onTimeUpdate(videoA)
            b.memory.onTimeUpdate(videoB)
            await flushPlaybackMemory()
            expect(repo.saveProgress).toHaveBeenCalledWith(1, 1000, 7200)
            expect(repo.saveProgress).toHaveBeenCalledWith(2, 3000, 7200)
            a.dispose()
            b.dispose()
        })
    })

    describe("when turned off", () => {
        beforeEach(() => setPreferences({ rememberPlaybackPosition: false }))

        it("neither looks up nor goes to a saved position", async () => {
            repo.getProgress.mockResolvedValue({ position: 1800, duration: 7200 })
            const { memory, dispose } = player(7)
            const video = fakeVideo()
            await memory.onCanPlay(video)
            expect(repo.getProgress).not.toHaveBeenCalled()
            expect(video.currentTime).toBe(0)
            dispose()
        })

        it("saves and forgets nothing", async () => {
            const { memory, dispose } = player(7)
            const video = fakeVideo()
            await memory.onCanPlay(video)
            video.currentTime = 2500
            vi.advanceTimersByTime(20_000)
            memory.onTimeUpdate(video)
            memory.onPause(video)
            memory.onEnded()
            await flushPlaybackMemory()
            expect(repo.saveProgress).not.toHaveBeenCalled()
            expect(repo.clearProgress).not.toHaveBeenCalled()
            dispose()
        })

        it("stops saving when it is turned off in the middle of a film", async () => {
            setPreferences({ rememberPlaybackPosition: true })
            const { memory, dispose } = player(7)
            const video = fakeVideo()
            await memory.onCanPlay(video)
            video.currentTime = 2500
            setPreferences({ rememberPlaybackPosition: false })
            memory.onPause(video)
            dispose()
            expect(repo.saveProgress).not.toHaveBeenCalled()
        })
    })
})
