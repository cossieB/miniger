import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDb } from "~/test/sqliteTestDb";

const test = createTestDb()
vi.mock("~/kysely/database", () => ({ db: test.db }))

const { clearProgress, getProgress, saveProgress } = await import("./progressRepository")
const { sqlite } = test

describe("playback progress", () => {
    beforeEach(() => {
        sqlite.exec(`
            DELETE FROM film_progress; DELETE FROM film;
            INSERT INTO film (film_id, path, title) VALUES (1, '/films/one.mkv', 'one'), (2, '/films/two.mkv', 'two'), (3, '/films/three.mkv', 'three');
        `)
    })

    it("has nothing for a film that hasn't been played", async () => {
        expect(await getProgress(1)).toBeUndefined()
    })

    it("remembers where a film was stopped, and how long the file was", async () => {
        await saveProgress(1, 1234.5, 7200)
        expect(await getProgress(1)).toEqual({ position: 1234.5, duration: 7200 })
        expect(await getProgress(2)).toBeUndefined()
    })

    it("keeps one row for a film however often it is saved", async () => {
        await saveProgress(1, 100, 7200)
        await saveProgress(1, 200, 7200)
        await saveProgress(1, 300, 7201)
        expect(await getProgress(1)).toEqual({ position: 300, duration: 7201 })
        expect(sqlite.prepare("SELECT COUNT(*) AS n FROM film_progress").get()).toEqual({ n: 1 })
    })

    it("refreshes when it was last saved", async () => {
        await saveProgress(1, 100, 7200)
        sqlite.exec(`UPDATE film_progress SET updated_at = '2000-01-01 00:00:00'`)
        await saveProgress(1, 200, 7200)
        const row = sqlite.prepare("SELECT updated_at AS at FROM film_progress").get() as { at: string }
        expect(row.at > "2000-01-01 00:00:00").toBe(true)
    })

    it("forgets one film, or several at once, and only those", async () => {
        await saveProgress(1, 100, 7200)
        await saveProgress(2, 200, 7200)
        await saveProgress(3, 300, 7200)
        await clearProgress(1)
        expect(await getProgress(1)).toBeUndefined()
        await clearProgress([2, 3])
        expect(await getProgress(2)).toBeUndefined()
        expect(await getProgress(3)).toBeUndefined()
    })

    it("does nothing when told to forget no one", async () => {
        await saveProgress(1, 100, 7200)
        await clearProgress([])
        expect(await getProgress(1)).toEqual({ position: 100, duration: 7200 })
    })

    it("goes when its film is removed from the library", async () => {
        await saveProgress(1, 100, 7200)
        sqlite.exec(`DELETE FROM film WHERE film_id = 1`)
        expect(sqlite.prepare("SELECT COUNT(*) AS n FROM film_progress").get()).toEqual({ n: 0 })
    })

    it("can't be saved for a film that isn't in the library", async () => {
        await expect(saveProgress(99, 100, 7200)).rejects.toThrow()
    })
})
