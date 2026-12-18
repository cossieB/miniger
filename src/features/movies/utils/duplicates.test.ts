import { describe, expect, it } from "vitest"
import { describeCopy, rankCopies, type Copy } from "./duplicates"
import { formatBytes } from "~/utils/conversions"

const metadata = (width: number, height: number, extra: { duration?: string, size?: string } = {}) =>
    JSON.stringify({
        streams: [
            { codec_name: "aac", codec_type: "audio", width: null, height: null },
            { codec_name: "h264", codec_type: "video", width, height },
        ],
        format: { duration: extra.duration ?? "5400.5", size: extra.size ?? "1000", bit_rate: "1" },
    })

const film = (filmId: number, json: string | null) => ({ filmId, title: `film ${filmId}`, path: `/m/${filmId}.mp4`, metadata: json })

describe("describeCopy", () => {
    it("reads the resolution and length of the video stream", () => {
        const copy = describeCopy(film(1, metadata(1920, 1080)), 4_000)
        expect(copy).toMatchObject({ filmId: 1, width: 1920, height: 1080, seconds: 5400.5, bytes: 4_000, unavailable: false })
    })

    it("knows nothing about a film that ffprobe has not seen", () => {
        expect(describeCopy(film(1, null), 10)).toMatchObject({ width: null, height: null, seconds: null, bytes: 10 })
    })

    it("does not trip over metadata that is not JSON", () => {
        expect(describeCopy(film(1, "{oops"), 10)).toMatchObject({ width: null, seconds: null, bytes: 10 })
    })

    it("falls back to the size ffprobe recorded when the file can't be reached", () => {
        const copy = describeCopy(film(1, metadata(1280, 720, { size: "123456" })), null)
        expect(copy.bytes).toBe(123456)
        expect(copy.unavailable).toBe(true)
    })

    it("has no size at all when the file is unreachable and nothing was recorded", () => {
        expect(describeCopy(film(1, null), null)).toMatchObject({ bytes: null, unavailable: true })
    })

    it("treats an audio-only file as having no resolution", () => {
        const json = JSON.stringify({ streams: [{ codec_name: "mp3", codec_type: "audio", width: null, height: null }], format: { duration: "10", size: "1", bit_rate: "1" } })
        expect(describeCopy(film(1, json), 1)).toMatchObject({ width: null, height: null, seconds: 10 })
    })
})

describe("rankCopies", () => {
    const copy = (filmId: number, width: number | null, height: number | null, bytes: number | null): Copy =>
        ({ filmId, title: "", path: "", width, height, seconds: null, bytes, unavailable: false })

    it("puts the highest resolution first, whatever the file sizes", () => {
        const ranked = rankCopies([copy(1, 1280, 720, 9_000), copy(2, 3840, 2160, 1_000), copy(3, 1920, 1080, 5_000)])
        expect(ranked.map(c => c.filmId)).toEqual([2, 3, 1])
    })

    it("breaks ties on resolution with the bigger file", () => {
        const ranked = rankCopies([copy(1, 1920, 1080, 2_000), copy(2, 1920, 1080, 5_000)])
        expect(ranked.map(c => c.filmId)).toEqual([2, 1])
    })

    it("counts a widescreen crop by its pixels, not its height alone", () => {
        const ranked = rankCopies([copy(1, 1920, 800, 1), copy(2, 1920, 1080, 1)])
        expect(ranked.map(c => c.filmId)).toEqual([2, 1])
    })

    it("sorts copies about which nothing is known last, and does not change the input", () => {
        const input = [copy(1, null, null, null), copy(2, 640, 480, null)]
        expect(rankCopies(input).map(c => c.filmId)).toEqual([2, 1])
        expect(input.map(c => c.filmId)).toEqual([1, 2])
    })
})

describe("formatBytes", () => {
    it("picks a readable unit", () => {
        expect(formatBytes(0)).toBe("0 B")
        expect(formatBytes(1023)).toBe("1023 B")
        expect(formatBytes(1536)).toBe("1.5 KB")
        expect(formatBytes(700 * 1024 * 1024)).toBe("700.0 MB")
        expect(formatBytes(4.5 * 1024 ** 3)).toBe("4.50 GB")
        expect(formatBytes(3 * 1024 ** 4)).toBe("3.00 TB")
    })
})
