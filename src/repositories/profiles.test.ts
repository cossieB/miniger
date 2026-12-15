import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDb } from "~/test/sqliteTestDb";

const test = createTestDb()
test.migrateProfiles()
vi.mock("~/kysely/database", () => ({ db: test.db }))

const filmRepo = await import("./filmsRepository")
const actorRepo = await import("./actorsRepository")
const tagRepo = await import("./tagRepository")
const studioRepo = await import("./studioRepository")
const profileRepo = await import("./profileRepository")

const { sqlite } = test
const MOVIES = 1

function film(path: string, profileId: number, opts: { studioId?: number, actors?: number[], tags?: string[] } = {}) {
    const { lastInsertRowid } = sqlite.prepare("INSERT INTO film (path, title, profile_id, studio_id) VALUES (?, ?, ?, ?)")
        .run(path, path, profileId, opts.studioId ?? null)
    const id = Number(lastInsertRowid)
    for (const a of opts.actors ?? []) sqlite.prepare("INSERT INTO actor_film VALUES (?, ?)").run(a, id)
    for (const t of opts.tags ?? []) sqlite.prepare("INSERT INTO film_tag VALUES (?, ?)").run(id, t)
    return id
}

describe("migration", () => {
    it("moves films that existed before profiles into the first profile", () => {
        const old = createTestDb()
        old.sqlite.exec("INSERT INTO film (path, title) VALUES ('/a', 'a'), ('/b', 'b')")
        old.migrateProfiles()
        const rows = old.sqlite.prepare("SELECT profile_id FROM film").all() as { profile_id: number }[]
        expect(rows.map(r => r.profile_id)).toEqual([1, 1])
        expect(old.sqlite.prepare("SELECT name FROM profile").all()).toEqual([{ name: "Movies" }])
    })
})

describe("profiles", () => {
    let anime: number, tv: number
    let actorA: number, actorB: number, actorC: number
    let nolan: number, ghibli: number, unused: number

    beforeEach(async () => {
        sqlite.exec(`
            DELETE FROM film; DELETE FROM actor; DELETE FROM studio; DELETE FROM profile; DELETE FROM app_setting;
            INSERT INTO profile (profile_id, name, icon, sort_order) VALUES (1, 'Movies', 'film', 0);
        `)
        anime = (await profileRepo.createProfile({ name: "Anime", icon: "sparkles" })).profileId
        tv = (await profileRepo.createProfile({ name: "TV Shows", icon: "tv" })).profileId
        actorA = Number(sqlite.prepare("INSERT INTO actor (name) VALUES ('A')").run().lastInsertRowid)
        actorB = Number(sqlite.prepare("INSERT INTO actor (name) VALUES ('B')").run().lastInsertRowid)
        actorC = Number(sqlite.prepare("INSERT INTO actor (name) VALUES ('Nobody yet')").run().lastInsertRowid)
        nolan = Number(sqlite.prepare("INSERT INTO studio (name) VALUES ('Nolan Co')").run().lastInsertRowid)
        ghibli = Number(sqlite.prepare("INSERT INTO studio (name) VALUES ('Ghibli')").run().lastInsertRowid)
        unused = Number(sqlite.prepare("INSERT INTO studio (name) VALUES ('Brand new')").run().lastInsertRowid)
    })

    it("lists profiles in order, with film counts", async () => {
        film("/m1", MOVIES); film("/m2", MOVIES); film("/a1", anime)
        const list = await profileRepo.allProfiles()
        expect(list.map(p => [p.name, Number(p.films)])).toEqual([["Movies", 2], ["Anime", 1], ["TV Shows", 0]])
    })

    it("rejects duplicate names regardless of case", async () => {
        await expect(profileRepo.createProfile({ name: "anime", icon: "film" })).rejects.toThrow(/UNIQUE/)
    })

    it("only returns films of the requested profile", async () => {
        film("/m1", MOVIES); film("/a1", anime); film("/a2", anime)
        expect((await filmRepo.findFilms({ profileId: anime })).map(f => f.path).sort()).toEqual(["/a1", "/a2"])
        expect((await filmRepo.findFilms({ profileId: tv }))).toEqual([])
    })

    it("combines the profile with other filters", async () => {
        film("/m1", MOVIES, { tags: ["drama"] }); film("/a1", anime, { tags: ["drama"] }); film("/a2", anime, { tags: ["action"] })
        const res = await filmRepo.findFilms({ profileId: anime, tags: ["drama"] })
        expect(res.map(f => f.path)).toEqual(["/a1"])
    })

    it("scopes tags and their counts", async () => {
        film("/m1", MOVIES, { tags: ["drama", "classic"] }); film("/a1", anime, { tags: ["drama"] }); film("/a2", anime, { tags: ["drama", "mecha"] })
        expect(await tagRepo.allTags(anime)).toEqual([{ tag: "drama", films: 2 }, { tag: "mecha", films: 1 }])
        expect(await tagRepo.allTags(tv)).toEqual([])
    })

    it("lists actors that appear in the profile, counted inside it, plus actors without films", async () => {
        film("/m1", MOVIES, { actors: [actorA] }); film("/a1", anime, { actors: [actorA, actorB] }); film("/a2", anime, { actors: [actorA] })
        const inAnime = await actorRepo.actorsInProfile(anime)
        expect(inAnime.map(a => [a.name, Number(a.appearances)])).toEqual([["A", 2], ["B", 1], ["Nobody yet", 0]])
        const inMovies = await actorRepo.actorsInProfile(MOVIES)
        expect(inMovies.map(a => [a.name, Number(a.appearances)])).toEqual([["A", 1], ["Nobody yet", 0]])
        // the global list used by pickers is unchanged
        expect((await actorRepo.allActors()).map(a => [a.name, Number(a.appearances)])).toEqual([["A", 3], ["B", 1], ["Nobody yet", 0]])
        expect(actorC).toBeGreaterThan(0)
    })

    it("scopes co-star pairings and co-star films", async () => {
        film("/m1", MOVIES, { actors: [actorA, actorB] }); film("/a1", anime, { actors: [actorA, actorB] }); film("/a2", anime, { actors: [actorA, actorB] })
        const pairs = await actorRepo.getActorPairings(anime, actorA)
        expect(pairs.map(p => [p.actorB, Number(p.together)])).toEqual([["B", 2]])
        expect((await actorRepo.getActorPairings(tv)).length).toBe(0)
        expect((await filmRepo.moviesByCostars(actorA, actorB, anime)).length).toBe(2)
        expect((await filmRepo.moviesByCostars(actorA, actorB)).length).toBe(3)
    })

    it("lists studios used by the profile plus studios nothing uses yet", async () => {
        film("/m1", MOVIES, { studioId: nolan }); film("/a1", anime, { studioId: ghibli })
        expect((await studioRepo.studiosInProfile(anime)).map(s => s.name)).toEqual(["Brand new", "Ghibli"])
        expect((await studioRepo.studiosInProfile(MOVIES)).map(s => s.name)).toEqual(["Brand new", "Nolan Co"])
        expect(unused).toBeGreaterThan(0)
    })

    describe("adding films", () => {
        it("uses each file's profile, falling back for missing or unknown profiles", async () => {
            const added = await filmRepo.addFilms([
                { title: "a", path: "/a", profileId: anime },
                { title: "b", path: "/b" },
                { title: "c", path: "/c", profileId: 9999 },
            ], tv)
            expect(Object.fromEntries(added.map(f => [f.path, f.profileId]))).toEqual({ "/a": anime, "/b": tv, "/c": tv })
        })

        it("skips existing paths and can count those that live in another profile", async () => {
            film("/x", MOVIES)
            const added = await filmRepo.addFilms([{ title: "x", path: "/x", profileId: anime }, { title: "y", path: "/y", profileId: anime }], anime)
            expect(added.map(f => f.path)).toEqual(["/y"])
            expect(await filmRepo.countInOtherProfiles([{ path: "/x", profileId: anime }])).toBe(1)
            expect(await filmRepo.countInOtherProfiles([{ path: "/x", profileId: MOVIES }])).toBe(0)
        })

        it("adds nothing for an empty list", async () => {
            expect(await filmRepo.addFilms([], MOVIES)).toEqual([])
        })
    })

    it("moves films between profiles, keeping tags and cast", async () => {
        const id = film("/m1", MOVIES, { actors: [actorA], tags: ["drama"] })
        await filmRepo.moveToProfile([id], anime)
        expect((await filmRepo.findFilms({ profileId: MOVIES }))).toEqual([])
        const moved = await filmRepo.findFilms({ profileId: anime })
        expect(moved.length).toBe(1)
        expect(JSON.parse(moved[0].tags as string)).toEqual(["drama"])
        expect(JSON.parse(moved[0].actors as string).length).toBe(1)
    })

    it("moves large selections in chunks", async () => {
        const ids = Array.from({ length: 1200 }, (_, i) => film(`/bulk${i}`, MOVIES))
        await filmRepo.moveToProfile(ids, anime)
        expect((await filmRepo.findFilms({ profileId: anime })).length).toBe(1200)
    })

    it("deleting a profile removes its films but not other profiles' films", async () => {
        film("/m1", MOVIES, { tags: ["x"] }); film("/a1", anime, { tags: ["y"] })
        await profileRepo.deleteProfile(anime)
        expect((await filmRepo.findFilms({ profileId: MOVIES })).length).toBe(1)
        expect(sqlite.prepare("SELECT COUNT(*) n FROM film").get()).toEqual({ n: 1 })
        expect(sqlite.prepare("SELECT COUNT(*) n FROM film_tag").get()).toEqual({ n: 1 })
    })

    it("refuses to delete the last profile", async () => {
        await profileRepo.deleteProfile(anime)
        await profileRepo.deleteProfile(tv)
        await expect(profileRepo.deleteProfile(MOVIES)).rejects.toThrow(/at least one/)
    })

    it("remembers the active profile", async () => {
        expect(await profileRepo.getActiveProfileId()).toBeNull()
        await profileRepo.setActiveProfileId(anime)
        await profileRepo.setActiveProfileId(tv)
        expect(await profileRepo.getActiveProfileId()).toBe(tv)
    })

    it("renames a profile and rejects a clashing name", async () => {
        const renamed = await profileRepo.updateProfile(anime, { name: "Animation" })
        expect(renamed.name).toBe("Animation")
        await expect(profileRepo.updateProfile(anime, { name: "tv shows" })).rejects.toThrow(/UNIQUE/)
    })
})
