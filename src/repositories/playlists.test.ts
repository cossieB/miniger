import { describe, expect, it, vi } from "vitest"
import { createTestDb } from "~/test/sqliteTestDb"

const test = createTestDb()
test.migrateProfiles()
vi.mock("~/kysely/database", () => ({ db: test.db }))

const { findFilms } = await import("./filmsRepository")
const playlists = await import("./playlistRepository")
const profiles = await import("./profileRepository")

const meta = JSON.stringify({
    streams: [{ codec_type: "video", codec_name: "hevc", width: 1920, height: 800 }],
    format: { duration: 7200, size: 2_000_000_000 }
})
test.sqlite.prepare("INSERT INTO film (film_id, path, title, profile_id, rating, metadata) VALUES (1, '/a.mkv', 'a', 1, 5, ?)").run(meta)
test.sqlite.exec(`
    INSERT INTO film (film_id, path, title, profile_id, date_added) VALUES (2, '/b.mp4', 'b', 1, '2000-01-01 00:00:00');
    INSERT INTO film_tag VALUES (1, 'x'), (2, 'x'), (2, 'y');
`)
const ids = async (f: Parameters<typeof findFilms>[0]) => (await findFilms(f)).map(r => r.filmId)

describe("search criteria", () => {
    it("matches all or any criteria and tags", async () => {
        expect(await ids({ tags: ["x", "y"] })).toEqual([2])
        expect(await ids({ tags: ["x", "y"], tagMatch: "any" })).toEqual([1, 2])
        expect(await ids({ minRating: 5, tags: ["y"] })).toEqual([])
        expect(await ids({ minRating: 5, tags: ["y"], match: "any" })).toEqual([1, 2])
        expect(await ids({ minRating: 5, match: "any", profileId: 99 })).toEqual([])
    })
    it("matches file metadata and date added", async () => {
        expect(await ids({ resolution: "1080", videoCodec: "HEVC", extension: ".mkv", minDuration: 119, maxSize: 2000 })).toEqual([1])
        expect(await ids({ addedWithinDays: 30 })).toEqual([1])
        expect(await ids({ addedBefore: "2001-01-01" })).toEqual([2])
    })
})

describe("auto playlists", () => {
    it("has defaults for old and new profiles that stay deleted", async () => {
        const [first] = await playlists.findPlaylists(1)
        expect(first.name).toBe("Recently added")
        await playlists.deletePlaylist(first.playlistId)
        expect((await playlists.findPlaylists(1)).map(p => p.name)).toEqual(["Masterpieces"])
        const { profileId } = await profiles.createProfile({ name: "TV", icon: "tv" })
        expect(await playlists.findPlaylists(profileId)).toHaveLength(2)
    })
})
