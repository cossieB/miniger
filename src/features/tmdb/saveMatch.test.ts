import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDb } from "~/test/sqliteTestDb";

const test = createTestDb()
vi.mock("~/kysely/database", () => ({ db: test.db }))

const { saveFilmMatch, saveActorMatch, toFilmMatch } = await import("./saveMatch")
const { sqlite } = test

const credit = (id: number, name: string, gender = 0) =>
    ({ id, name, gender, known_for_department: "Acting", profile_path: null })

const NEW_MATCH = { tmdbId: 500, title: "Alien", releaseDate: "1979-05-25", posterPath: "/p.jpg", genres: ["Horror", "Sci-Fi"] }
const NEW_CAST = [credit(1, "Sigourney Weaver", 1), credit(2, "Tom Skerritt", 2)]

const film = (filmId = 1) => sqlite.prepare("SELECT title, tmdb_id AS tmdbId, release_date AS releaseDate FROM film WHERE film_id = ?").get(filmId) as
    { title: string, tmdbId: number | null, releaseDate: string | null }
const cast = (filmId = 1) => (sqlite.prepare("SELECT a.name AS name FROM actor_film af JOIN actor a USING (actor_id) WHERE af.film_id = ? ORDER BY a.name").all(filmId) as { name: string }[]).map(r => r.name)
const tags = (filmId = 1) => (sqlite.prepare("SELECT tag FROM film_tag WHERE film_id = ? ORDER BY tag").all(filmId) as { tag: string }[]).map(r => r.tag)

/** A film someone has already tagged and edited by hand. */
function taggedFilm() {
    sqlite.exec(`
        INSERT INTO film (film_id, path, title, tmdb_id, release_date) VALUES (1, '/films/mine.mkv', 'My title', 7, '2000-01-01');
        INSERT INTO actor (actor_id, name, tmdb_id) VALUES (50, 'Old Actor', 70);
        INSERT INTO actor_film (actor_id, film_id) VALUES (50, 1);
        INSERT INTO film_tag (film_id, tag) VALUES (1, 'my tag');
    `)
}

describe("saving a TMDB match on a film", () => {
    beforeEach(() => {
        sqlite.exec(`DELETE FROM actor_film; DELETE FROM film_tag; DELETE FROM actor; DELETE FROM film;`)
    })

    for (const overwrite of [true, false]) {
        it(`fills in a film that has not been tagged yet (overwrite ${overwrite})`, async () => {
            sqlite.exec(`INSERT INTO film (film_id, path, title) VALUES (1, '/films/Alien.1979.1080p.mkv', 'Alien.1979.1080p')`)
            const { actors } = await saveFilmMatch(1, NEW_MATCH, NEW_CAST, overwrite)
            expect(film()).toEqual({ title: "Alien", tmdbId: 500, releaseDate: "1979-05-25" })
            expect(cast()).toEqual(["Sigourney Weaver", "Tom Skerritt"])
            expect(tags()).toEqual(["Horror", "Sci-Fi"])
            // the cast comes back so their photos can be fetched
            expect(actors.map(a => a.tmdbId).sort()).toEqual([1, 2])
            expect(sqlite.prepare("SELECT gender FROM actor WHERE tmdb_id = 1").get()).toEqual({ gender: "F" })
        })
    }

    it("replaces everything a film has when overwriting", async () => {
        taggedFilm()
        await saveFilmMatch(1, NEW_MATCH, NEW_CAST, true)
        expect(film()).toEqual({ title: "Alien", tmdbId: 500, releaseDate: "1979-05-25" })
        expect(cast()).toEqual(["Sigourney Weaver", "Tom Skerritt"])
        expect(tags()).toEqual(["Horror", "Sci-Fi"])
        // the old actor is only taken off this film; they may be in others
        expect(sqlite.prepare("SELECT COUNT(*) AS n FROM actor WHERE actor_id = 50").get()).toEqual({ n: 1 })
    })

    it("keeps everything a film already has when only filling in", async () => {
        taggedFilm()
        const { actors } = await saveFilmMatch(1, NEW_MATCH, NEW_CAST, false)
        expect(film()).toEqual({ title: "My title", tmdbId: 7, releaseDate: "2000-01-01" })
        expect(cast()).toEqual(["Old Actor"])
        expect(tags()).toEqual(["my tag"])
        expect(actors).toEqual([])
    })

    it("fills in what is empty, and leaves what is there, when only filling in", async () => {
        // a date and a tag typed in by hand on a film TMDB hasn't seen: no cast
        sqlite.exec(`
            INSERT INTO film (film_id, path, title, release_date) VALUES (1, '/films/x.mkv', 'x', '1999-09-09');
            INSERT INTO film_tag (film_id, tag) VALUES (1, 'favourite');
        `)
        await saveFilmMatch(1, NEW_MATCH, NEW_CAST, false)
        expect(film()).toEqual({ title: "Alien", tmdbId: 500, releaseDate: "1999-09-09" })
        expect(cast()).toEqual(["Sigourney Weaver", "Tom Skerritt"])
        expect(tags()).toEqual(["favourite"])
    })

    it("treats a blank release date as empty", async () => {
        sqlite.exec(`INSERT INTO film (film_id, path, title, tmdb_id, release_date) VALUES (1, '/films/x.mkv', 'x', 7, '')`)
        await saveFilmMatch(1, NEW_MATCH, [], false)
        expect(film().releaseDate).toBe("1979-05-25")
    })

    it("does not wipe what a film has when TMDB has nothing to replace it with", async () => {
        taggedFilm()
        await saveFilmMatch(1, { tmdbId: 500, title: "Alien", genres: [] }, [], true)
        expect(film()).toEqual({ title: "Alien", tmdbId: 500, releaseDate: "2000-01-01" })
        expect(cast()).toEqual(["Old Actor"])
        expect(tags()).toEqual(["my tag"])
    })

    it("still saves the title and tags when TMDB lists no cast", async () => {
        sqlite.exec(`INSERT INTO film (film_id, path, title) VALUES (1, '/films/x.mkv', 'x')`)
        await saveFilmMatch(1, NEW_MATCH, [], true)
        expect(film().title).toBe("Alien")
        expect(tags()).toEqual(["Horror", "Sci-Fi"])
        expect(cast()).toEqual([])
    })

    it("updates an actor TMDB already knows only when overwriting, and never loses a known gender", async () => {
        sqlite.exec(`
            INSERT INTO film (film_id, path, title) VALUES (1, '/films/x.mkv', 'x');
            INSERT INTO actor (actor_id, name, gender, tmdb_id) VALUES (60, 'S. Weaver', 'F', 1), (61, 'T Skerritt', NULL, 2);
        `)
        // no gender from TMDB for the first, one for the second
        await saveFilmMatch(1, NEW_MATCH, [credit(1, "Sigourney Weaver", 0), credit(2, "Tom Skerritt", 2)], false)
        expect(sqlite.prepare("SELECT name, gender FROM actor WHERE actor_id IN (60, 61) ORDER BY actor_id").all()).toEqual([
            { name: "S. Weaver", gender: "F" },
            { name: "T Skerritt", gender: "M" },
        ])
        sqlite.exec(`DELETE FROM actor_film`)
        await saveFilmMatch(1, { ...NEW_MATCH, tmdbId: 501 }, [credit(1, "Sigourney Weaver", 0)], true)
        expect(sqlite.prepare("SELECT name, gender FROM actor WHERE actor_id = 60").get()).toEqual({ name: "Sigourney Weaver", gender: "F" })
    })

    it("saves nothing at all when part of it fails", async () => {
        taggedFilm()
        // another film already has the TMDB id this one is being matched to
        sqlite.exec(`INSERT INTO film (film_id, path, title, tmdb_id) VALUES (2, '/films/other.mkv', 'other', 500)`)
        await expect(saveFilmMatch(1, NEW_MATCH, NEW_CAST, true)).rejects.toThrow()
        expect(film()).toEqual({ title: "My title", tmdbId: 7, releaseDate: "2000-01-01" })
        expect(cast()).toEqual(["Old Actor"])
        expect(tags()).toEqual(["my tag"])
    })
})

describe("turning a TMDB result into a match", () => {
    it("reads a movie", () => {
        expect(toFilmMatch({ id: 1, title: "Alien", release_date: "1979-05-25", poster_path: "/p.jpg", genres: [{ name: "Horror" }] }))
            .toEqual({ tmdbId: 1, title: "Alien", releaseDate: "1979-05-25", posterPath: "/p.jpg", genres: ["Horror"] })
    })

    it("reads a series", () => {
        expect(toFilmMatch({ id: 2, name: "Dark", first_air_date: "2017-12-01", poster_path: undefined, genres: [] }))
            .toEqual({ tmdbId: 2, title: "Dark", releaseDate: "2017-12-01", posterPath: undefined, genres: [] })
    })
})

describe("saving a TMDB match on an actor", () => {
    const detail = { id: 99, name: "Sigourney Weaver", gender: 1, birthday: "1949-10-08", imdb_id: undefined, profile_path: undefined }
    const actor = () => sqlite.prepare("SELECT name, gender, dob, tmdb_id AS tmdbId FROM actor WHERE actor_id = 1").get()

    beforeEach(() => sqlite.exec(`DELETE FROM actor_film; DELETE FROM actor;`))

    for (const overwrite of [true, false]) {
        it(`fills in an actor that has not been linked yet (overwrite ${overwrite})`, async () => {
            sqlite.exec(`INSERT INTO actor (actor_id, name) VALUES (1, 'sigourney weaver')`)
            await saveActorMatch(1, detail, overwrite)
            expect(actor()).toEqual({ name: "Sigourney Weaver", gender: "F", dob: "1949-10-08", tmdbId: 99 })
        })
    }

    it("replaces what an actor has when overwriting, but keeps a gender TMDB doesn't know", async () => {
        sqlite.exec(`INSERT INTO actor (actor_id, name, gender, dob, tmdb_id) VALUES (1, 'Sigourney', 'M', '1950-01-01', 5)`)
        await saveActorMatch(1, { ...detail, gender: 0 }, true)
        expect(actor()).toEqual({ name: "Sigourney Weaver", gender: "M", dob: "1949-10-08", tmdbId: 99 })
    })

    it("keeps what an actor has when only filling in, and fills the empty fields", async () => {
        sqlite.exec(`INSERT INTO actor (actor_id, name, gender, tmdb_id) VALUES (1, 'Sigourney', 'M', 5)`)
        await saveActorMatch(1, detail, false)
        expect(actor()).toEqual({ name: "Sigourney", gender: "M", dob: "1949-10-08", tmdbId: 5 })
    })
})
