import { describe, expect, it } from "vitest";
import { pickRandom, releasedOn } from "./homePicks";

const films = Array.from({ length: 50 }, (_, i) => ({ filmId: i + 1 }))
const ids = (list: { filmId: number }[]) => list.map(film => film.filmId)

describe("random picks", () => {
    it("stays the same for a seed, and differs between seeds", () => {
        expect(ids(pickRandom(films, 123, 12))).toEqual(ids(pickRandom([...films].reverse(), 123, 12)))
        expect(ids(pickRandom(films, 123, 12))).not.toEqual(ids(pickRandom(films, 456, 12)))
    })

    it("picks no film twice, and no more than there are", () => {
        expect(new Set(ids(pickRandom(films, 7, 12))).size).toBe(12)
        expect(pickRandom(films.slice(0, 3), 7, 12)).toHaveLength(3)
    })
})

describe("released on this day", () => {
    const dated = ["1999-12-23", "2010-12-23", "2010-12-24", "2090-12-23", null, "2000-02-29"]
        .map(releaseDate => ({ releaseDate }))
    const on = (date: Date) => releasedOn(dated, date).map(film => film.releaseDate)

    it("matches the month and day of past years, newest first", () => {
        expect(on(new Date(2026, 11, 23))).toEqual(["2010-12-23", "1999-12-23"])
    })

    it("shows 29 February on the 28th only outside leap years", () => {
        expect(on(new Date(2027, 1, 28))).toEqual(["2000-02-29"])
        expect(on(new Date(2028, 1, 28))).toEqual([])
    })
})
