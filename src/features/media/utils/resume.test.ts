import { describe, expect, it } from "vitest";
import { formatTime, isFinished, progressAction, resumeAt } from "./resume";

describe("what to do with a position", () => {
    it("remembers one in the middle of a film", () => {
        expect(progressAction(1800, 7200)).toBe("save")
    })

    it("forgets one that is barely a start, so rewinding to the beginning starts over next time", () => {
        expect(progressAction(0, 7200)).toBe("clear")
        expect(progressAction(4.9, 7200)).toBe("clear")
        expect(progressAction(5, 7200)).toBe("save")
    })

    it("forgets one that has watched the film, credits included", () => {
        // the last 5% of a two hour film is six minutes
        expect(progressAction(7200 * 0.95 - 1, 7200)).toBe("save")
        expect(progressAction(7200 * 0.95, 7200)).toBe("clear")
        expect(progressAction(7195, 7200)).toBe("clear")
    })

    it("forgets the last ten seconds of a short video, where 5% would be nothing", () => {
        expect(isFinished(100, 120)).toBe(false)
        expect(isFinished(111, 120)).toBe(true)
    })

    it("leaves things as they are when nothing is known about the video yet", () => {
        for (const [position, duration] of [[10, NaN], [10, Infinity], [10, 0], [NaN, 100], [10, -1]])
            expect(progressAction(position, duration)).toBe("ignore")
    })
})

describe("where to carry on from", () => {
    it("is the saved position when the film is the one it was saved for", () => {
        expect(resumeAt({ position: 1800, duration: 7200 }, 7200)).toBe(1800)
        // a second or so either way is the same file reported a little differently
        expect(resumeAt({ position: 1800, duration: 7200.4 }, 7200)).toBe(1800)
    })

    it("is nowhere when nothing was saved", () => {
        expect(resumeAt(undefined, 7200)).toBeUndefined()
    })

    it("is nowhere when the file has been replaced by one of another length", () => {
        expect(resumeAt({ position: 1800, duration: 7200 }, 3600)).toBeUndefined()
    })

    it("is nowhere for a position that wouldn't be saved today", () => {
        expect(resumeAt({ position: 2, duration: 7200 }, 7200)).toBeUndefined()
        expect(resumeAt({ position: 7100, duration: 7200 }, 7200)).toBeUndefined()
    })

    it("is nowhere while the length is unknown", () => {
        expect(resumeAt({ position: 1800, duration: 7200 }, NaN)).toBeUndefined()
    })
})

describe("showing a time", () => {
    it("is minutes and seconds under an hour", () => {
        expect(formatTime(0)).toBe("0:00")
        expect(formatTime(754)).toBe("12:34")
        expect(formatTime(59.9)).toBe("0:59")
    })

    it("has hours from an hour on", () => {
        expect(formatTime(3723)).toBe("1:02:03")
        expect(formatTime(36000)).toBe("10:00:00")
    })

    it("is never negative", () => {
        expect(formatTime(-5)).toBe("0:00")
    })
})
