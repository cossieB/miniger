import { describe, expect, it } from "vitest";
import { SessionSchema } from "./session";

describe("session", () => {
    it("has no miniplayer height until one has been saved, so older sessions still load", () => {
        const session = SessionSchema.parse({ list: [], view: "grid" })
        expect(session.miniplayerHeight).toBeUndefined()
    })

    it("keeps a saved miniplayer height", () => {
        expect(SessionSchema.parse({ miniplayerHeight: 0.4 }).miniplayerHeight).toBe(0.4)
    })

    it("ignores a miniplayer height that makes no sense instead of failing the whole session", () => {
        for (const bad of [0, -1, 5, "tall", null]) {
            const session = SessionSchema.parse({ miniplayerHeight: bad, view: "table" })
            expect(session.miniplayerHeight).toBeUndefined()
            expect(session.view).toBe("table")
        }
    })

    it("keeps the actors table's sort, and drops one it doesn't recognise", () => {
        const actorsSort = [{ id: "appearances", desc: true }]
        expect(SessionSchema.parse({ actorsSort }).actorsSort).toEqual(actorsSort)
        expect(SessionSchema.parse({}).actorsSort).toEqual([])
        expect(SessionSchema.parse({ actorsSort: [{ id: "height" }] }).actorsSort).toEqual([])
    })
})
