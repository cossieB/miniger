import { beforeEach, describe, expect, it, vi } from "vitest";

const createTempPlaylist = vi.hoisted(() => vi.fn())
vi.mock("./createTempPlaylist", () => ({ createTempPlaylist }))

const { openFilm } = await import("./openFilm")
const { state } = await import("~/state")

const film = { title: "Alien", path: "/films/alien.mkv", filmId: 7, rowId: "r1" } as any

describe("opening a film by double-click", () => {
    beforeEach(() => {
        createTempPlaylist.mockReset()
        state.sidePanel.setFiles([])
        state.miniplayer.setVideo(undefined as any)
    })

    it("plays it in the player: only that film in the side panel, then the play page", async () => {
        const navigate = vi.fn()
        await openFilm(film, "play", navigate)
        expect(state.sidePanel.list.map(f => f.path)).toEqual(["/films/alien.mkv"])
        expect(navigate).toHaveBeenCalledWith("/play?rowId=" + state.sidePanel.list[0].rowId)
        expect(createTempPlaylist).not.toHaveBeenCalled()
    })

    it("plays it in the miniplayer without leaving the page", async () => {
        const navigate = vi.fn()
        await openFilm(film, "miniplayer", navigate)
        expect(state.miniplayer.video).toEqual({ path: "/films/alien.mkv", title: "Alien", filmId: 7 })
        expect(navigate).not.toHaveBeenCalled()
        expect(state.sidePanel.list).toEqual([])
    })

    it("opens it in the default player without touching the app's own players", async () => {
        const navigate = vi.fn()
        await openFilm(film, "external", navigate)
        expect(createTempPlaylist).toHaveBeenCalledWith([film])
        expect(navigate).not.toHaveBeenCalled()
        expect(state.sidePanel.list).toEqual([])
    })
})
