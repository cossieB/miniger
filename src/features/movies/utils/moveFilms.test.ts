import { describe, expect, it, vi } from "vitest";
import { moveFilms, type MoveDeps } from "./moveFilms";

const deps = (overrides: Partial<MoveDeps> = {}) => ({
    destination: vi.fn(async (path: string) => path.replace("/old/", "/new/")),
    moveFile: vi.fn(async (_from: string, _to: string) => { }),
    findFilmId: vi.fn(async (_path: string): Promise<number | undefined> => undefined),
    updatePath: vi.fn(async (_id: number, _path: string) => true),
    onMoved: vi.fn((_from: string, _to: string) => { }),
    onProgress: vi.fn((_file: number, _total: number) => { }),
    ...overrides,
})

describe("moving films", () => {
    it("moves each file once and saves the new paths", async () => {
        const d = deps({ findFilmId: vi.fn(async () => 2) })
        const films = [{ path: "/old/a.mkv", filmId: 1 }, { path: "/old/b.mkv" }, { path: "/old/a.mkv", filmId: 1 }]
        expect(await moveFilms(films, d)).toEqual({ moved: 2, failures: [] })
        expect(d.moveFile).toHaveBeenCalledTimes(2)
        expect(vi.mocked(d.updatePath).mock.calls).toEqual([[1, "/new/a.mkv"], [2, "/new/b.mkv"]])
    })

    it("carries on after a file that can't be moved", async () => {
        const d = deps({
            moveFile: vi.fn(async (from: string) => { if (from.endsWith("a.mkv")) throw new Error("already exists") })
        })
        const result = await moveFilms([{ path: "/old/a.mkv", filmId: 1 }, { path: "/old/b.mkv", filmId: 2 }], d)
        expect(result).toEqual({ moved: 1, failures: ["already exists"] })
        expect(d.updatePath).toHaveBeenCalledTimes(1)
        expect(vi.mocked(d.onMoved).mock.calls).toEqual([["/old/b.mkv", "/new/b.mkv"]])
    })

    it("puts a file back when the database can't be updated", async () => {
        const d = deps({ updatePath: vi.fn(async () => false) })
        const result = await moveFilms([{ path: "/old/a.mkv", filmId: 1 }], d)
        expect(result.moved).toBe(0)
        expect(result.failures).toHaveLength(1)
        expect(d.onMoved).not.toHaveBeenCalled()
        expect(d.moveFile).toHaveBeenLastCalledWith("/new/a.mkv", "/old/a.mkv")
    })

    it("leaves a file that is already in the folder", async () => {
        const d = deps()
        expect(await moveFilms([{ path: "/new/a.mkv", filmId: 1 }], d)).toEqual({ moved: 0, failures: [] })
        expect(d.moveFile).not.toHaveBeenCalled()
    })
})
