import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, THEMES } from "~/repositories/settingsRepository";
import { CELL_HEIGHT, POSTER_HEIGHT, posterWidth } from "~/constants";
import {
    CAST_LIMIT_CHOICES, DEPTH_CHOICES, DOUBLE_CLICK_CHOICES, HEIGHT_CHOICES, MOVIE_COLUMNS, POSTER_SIZE_CHOICES, QUALITY_CRF, THEME_CHOICES, columnVisibility, parseIgnorePatterns, scanOptions, transcodeChoices, transcodeOptions
} from "./options";

describe("scan options", () => {
    it("turns the ignore text into patterns, dropping blanks and comments", () => {
        expect(parseIgnorePatterns("*sample*\r\n\r\n  extras  \n# my notes\n@eaDir")).toEqual(["*sample*", "extras", "@eaDir"])
        expect(parseIgnorePatterns("")).toEqual([])
    })

    it("hands the command what it takes", () => {
        expect(scanOptions({ scanMaxDepth: 5, scanIgnore: "a\nb" })).toEqual({ maxDepth: 5, ignore: ["a", "b"] })
    })

    it("offers the default depth among the choices", () => {
        expect(DEPTH_CHOICES.map(c => c.value)).toContain(DEFAULT_SETTINGS.scanMaxDepth)
    })
})

describe("transcode options", () => {
    it("encodes by default exactly as before there were options", () => {
        expect(transcodeOptions(DEFAULT_SETTINGS)).toEqual({ crf: 23, preset: "fast", maxHeight: null, audio: "copy" })
    })

    it("maps the quality names to CRF values, better quality being lower", () => {
        expect(QUALITY_CRF.high).toBeLessThan(QUALITY_CRF.balanced)
        expect(QUALITY_CRF.balanced).toBeLessThan(QUALITY_CRF.small)
    })

    it("passes a size limit, and none for the original size", () => {
        expect(transcodeOptions({ ...DEFAULT_SETTINGS, transcodeHeight: 720 }).maxHeight).toBe(720)
        expect(transcodeOptions({ ...DEFAULT_SETTINGS, transcodeHeight: 0 }).maxHeight).toBeNull()
        expect(HEIGHT_CHOICES.map(c => c.value)).toContain(0)
    })

    it("gives each video its own copy of the settings to change", () => {
        const first = transcodeChoices(DEFAULT_SETTINGS)
        const second = transcodeChoices(DEFAULT_SETTINGS)
        first.transcodeQuality = "small"
        expect(second.transcodeQuality).toBe("balanced")
        // only the four transcode options, not the rest of the settings
        expect(Object.keys(first).sort()).toEqual(["transcodeAudio", "transcodeHeight", "transcodeQuality", "transcodeSpeed"])
    })

    it("offers every double-click action, starting with the one that always existed", () => {
        expect(DOUBLE_CLICK_CHOICES.map(c => c.value)).toEqual(["play", "miniplayer", "external"])
        expect(DEFAULT_SETTINGS.doubleClickAction).toBe("play")
    })
})

describe("poster grid", () => {
    it("keeps the size the grid always had as the default", () => {
        expect(DEFAULT_SETTINGS.posterSize).toBe("medium")
        expect(POSTER_HEIGHT.medium).toBe(CELL_HEIGHT)
        expect(posterWidth(CELL_HEIGHT)).toBe(330)
        expect(DEFAULT_SETTINGS.showTitle).toBe(true)
        expect(DEFAULT_SETTINGS.showRating).toBe(true)
    })

    it("offers each size, growing from small to large", () => {
        expect(POSTER_SIZE_CHOICES.map(c => c.value)).toEqual(["small", "medium", "large"])
        expect(POSTER_HEIGHT.small).toBeLessThan(POSTER_HEIGHT.medium)
        expect(POSTER_HEIGHT.medium).toBeLessThan(POSTER_HEIGHT.large)
    })
})

describe("movie table columns", () => {
    it("shows every column by default", () => {
        expect(DEFAULT_SETTINGS.hiddenColumns).toEqual([])
        expect(columnVisibility([])).toEqual({})
    })

    it("hides the columns listed", () => {
        expect(columnVisibility(["size", "path"])).toEqual({ size: false, path: false })
    })

    it("never hides the title, however it got into the list", () => {
        expect(columnVisibility(["title", "rating"])).toEqual({ rating: false })
        expect(MOVIE_COLUMNS.find(c => c.id === "title")?.always).toBe(true)
    })

    it("lists each column once", () => {
        const ids = MOVIE_COLUMNS.map(c => c.id)
        expect(new Set(ids).size).toBe(ids.length)
    })
})

describe("themes", () => {
    it("offers every theme once, starting with the default", () => {
        expect(THEME_CHOICES.map(c => c.value)).toEqual([...THEMES])
        expect(THEME_CHOICES[0].value).toBe(DEFAULT_SETTINGS.theme)
    })
})

describe("autotag", () => {
    it("imports five cast members and overwrites, as it always has", () => {
        expect(DEFAULT_SETTINGS.autotagCastLimit).toBe(5)
        expect(DEFAULT_SETTINGS.autotagOverwrite).toBe(true)
    })

    it("offers the default among the cast limits", () => {
        expect(CAST_LIMIT_CHOICES.map(c => c.value)).toContain(DEFAULT_SETTINGS.autotagCastLimit)
        expect(CAST_LIMIT_CHOICES.every(c => c.value >= 1)).toBe(true)
    })
})
