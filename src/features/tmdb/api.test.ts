import { afterEach, describe, expect, it, vi } from "vitest"
import { TMDBClient } from "./api"

function mockFetch(body: unknown) {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => body })))
}

describe("TMDBClient.getCredits", () => {
    afterEach(() => vi.unstubAllGlobals())
    const client = new TMDBClient("key")
    const cast = [
        { id: 1, name: "A", gender: 1, known_for_department: "Acting" },
        { id: 2, name: "Director", gender: 2, known_for_department: "Directing" },
        ...[3, 4, 5, 6, 7, 8, 9].map(id => ({ id, name: `Actor ${id}`, gender: 2, known_for_department: "Acting" })),
    ]

    it("returns the first five actors unless asked for more or fewer", async () => {
        mockFetch({ cast })
        expect((await client.getCredits(1)).map(c => c.id)).toEqual([1, 3, 4, 5, 6])
    })

    it("returns as many actors as it is asked for, skipping the crew", async () => {
        mockFetch({ cast })
        expect((await client.getCredits(1, "movie", 2)).map(c => c.id)).toEqual([1, 3])
        expect((await client.getCredits(1, "movie", 20)).map(c => c.id)).toEqual([1, 3, 4, 5, 6, 7, 8, 9])
    })

    it("returns no one for a limit of zero", async () => {
        mockFetch({ cast })
        expect(await client.getCredits(1, "movie", 0)).toEqual([])
    })
})

describe("TMDBClient.detail", () => {
    afterEach(() => vi.unstubAllGlobals())
    const client = new TMDBClient("key")

    it("accepts a movie with no poster and an empty release date", async () => {
        mockFetch({ id: 1, title: "Obscure", release_date: "", poster_path: null, genres: [] })
        const movie = await client.detail(1, "movie")
        expect(movie).not.toBeNull()
        expect(movie?.poster_path).toBeUndefined()
        expect(movie?.release_date).toBeUndefined()
    })

    it("accepts a person with no photo, birthday or imdb id", async () => {
        mockFetch({ id: 2, name: "Someone", profile_path: null, imdb_id: null, birthday: null, gender: 0 })
        const person = await client.detail(2, "person")
        expect(person).not.toBeNull()
        expect(person?.profile_path).toBeUndefined()
    })

    it("still returns real values", async () => {
        mockFetch({ id: 3, title: "Known", release_date: "2001-02-03", poster_path: "/p.jpg", genres: [{ name: "Drama" }] })
        const movie = await client.detail(3, "movie")
        expect(movie).toMatchObject({ release_date: "2001-02-03", poster_path: "/p.jpg" })
    })
})
