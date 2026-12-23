import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDb } from "~/test/sqliteTestDb";

const test = createTestDb()
vi.mock("~/kysely/database", () => ({ db: test.db }))

const { DEFAULT_SETTINGS, getSettings, setSetting, MAX_DUPLICATE_THRESHOLD } = await import("./settingsRepository")
const profileRepo = await import("./profileRepository")

const { sqlite } = test

describe("settings", () => {
    beforeEach(() => {
        sqlite.exec(`DELETE FROM app_setting;`)
    })

    it("has the defaults the app used before there were settings", async () => {
        expect(await getSettings()).toEqual(DEFAULT_SETTINGS)
        expect(DEFAULT_SETTINGS).toMatchObject({
            restoreSession: true,
            doubleClickAction: "play",
            rememberPlaybackPosition: true,
            autotagCastLimit: 5,
            autotagOverwrite: true,
            externalPlayer: "",
            posterSize: "medium",
            showTitle: true,
            showRating: true,
            hiddenColumns: [],
            toastSeconds: 6,
            scanMaxDepth: 3,
            scanIgnore: "",
            transcodeQuality: "balanced",
            transcodeSpeed: "fast",
            transcodeHeight: 0,
            transcodeAudio: "copy",
            backupKeep: 10,
            backupEveryHours: 24,
            duplicateThreshold: 2,
            theme: "volt",
        })
    })

    it("remembers the theme, and ignores one that no longer exists", async () => {
        await setSetting("theme", "daylight")
        expect((await getSettings()).theme).toBe("daylight")
        sqlite.exec(`UPDATE app_setting SET value = '"neon"' WHERE key = 'setting.theme';`)
        expect((await getSettings()).theme).toBe("volt")
    })

    it("remembers what was saved, and changes one setting without touching the others", async () => {
        await setSetting("restoreSession", false)
        await setSetting("scanMaxDepth", 6)
        await setSetting("scanIgnore", "*sample*\nextras")
        await setSetting("scanMaxDepth", 1)
        expect(await getSettings()).toEqual({
            ...DEFAULT_SETTINGS,
            restoreSession: false,
            scanMaxDepth: 1,
            scanIgnore: "*sample*\nextras",
        })
    })

    it("remembers the double-click action, and ignores one that no longer exists", async () => {
        await setSetting("doubleClickAction", "miniplayer")
        expect((await getSettings()).doubleClickAction).toBe("miniplayer")
        sqlite.exec(`UPDATE app_setting SET value = '"teleport"' WHERE key = 'setting.doubleClickAction';`)
        expect((await getSettings()).doubleClickAction).toBe("play")
    })

    it("remembers the poster options, the chosen player and the hidden columns", async () => {
        await setSetting("posterSize", "large")
        await setSetting("showTitle", false)
        await setSetting("externalPlayer", "C:\\Program Files\\VideoLAN\\VLC\\vlc.exe")
        await setSetting("hiddenColumns", ["size", "path"])
        expect(await getSettings()).toMatchObject({
            posterSize: "large",
            showTitle: false,
            showRating: true,
            externalPlayer: "C:\\Program Files\\VideoLAN\\VLC\\vlc.exe",
            hiddenColumns: ["size", "path"],
        })
    })

    it("remembers the autotag choices, and ignores a cast limit that makes no sense", async () => {
        await setSetting("autotagCastLimit", 15)
        await setSetting("autotagOverwrite", false)
        expect(await getSettings()).toMatchObject({ autotagCastLimit: 15, autotagOverwrite: false })
        sqlite.exec(`UPDATE app_setting SET value = '0' WHERE key = 'setting.autotagCastLimit';`)
        expect((await getSettings()).autotagCastLimit).toBe(5)
    })

    it("ignores poster and column values that make no sense", async () => {
        sqlite.exec(`
            INSERT INTO app_setting (key, value) VALUES
                ('setting.posterSize', '"huge"'),
                ('setting.hiddenColumns', '"size"'),
                ('setting.externalPlayer', '42');
        `)
        expect(await getSettings()).toEqual(DEFAULT_SETTINGS)
    })

    it("remembers 0 seconds, which keeps toasts up until dismissed", async () => {
        await setSetting("toastSeconds", 0)
        expect((await getSettings()).toastSeconds).toBe(0)
    })

    it("remembers the last duplicate threshold, including 0", async () => {
        await setSetting("duplicateThreshold", 7)
        expect((await getSettings()).duplicateThreshold).toBe(7)
        await setSetting("duplicateThreshold", 0)
        expect((await getSettings()).duplicateThreshold).toBe(0)
    })

    it("falls back to the default for a value that is damaged or out of range", async () => {
        sqlite.exec(`
            INSERT INTO app_setting (key, value) VALUES
                ('setting.scanMaxDepth', '{not json'),
                ('setting.backupKeep', '0'),
                ('setting.transcodeQuality', '"ultra"'),
                ('setting.transcodeHeight', '1234'),
                ('setting.duplicateThreshold', '${MAX_DUPLICATE_THRESHOLD + 1}'),
                ('setting.restoreSession', 'false');
        `)
        expect(await getSettings()).toEqual({ ...DEFAULT_SETTINGS, restoreSession: false })
    })

    it("lives next to the other rows of app_setting without disturbing them", async () => {
        await profileRepo.setActiveProfileId(1)
        await setSetting("backupKeep", 5)
        expect(await profileRepo.getActiveProfileId()).toBe(1)
        expect((await getSettings()).backupKeep).toBe(5)
    })
})
