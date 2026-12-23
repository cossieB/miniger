// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest"

const invoke = vi.hoisted(() => vi.fn())
vi.mock("@tauri-apps/api/core", () => ({ invoke }))
vi.mock("@tauri-apps/plugin-dialog", () => ({ open: vi.fn() }))
const getSettings = vi.hoisted(() => vi.fn())
vi.mock("~/repositories/settingsRepository", () => ({ getSettings }))

import { readDirectories } from "./readDirectories"
import { state } from "~/state"

describe("readDirectories", () => {
    beforeEach(() => {
        invoke.mockReset()
        getSettings.mockReset()
        getSettings.mockResolvedValue({ scanMaxDepth: 3, scanIgnore: "" })
        vi.spyOn(console, "error").mockImplementation(() => {})
    })

    it("keeps scanning when one folder is unreachable and says which one", async () => {
        invoke.mockImplementation(async (_cmd: string, { path }: { path: string }) => {
            if (path === "/offline") throw { message: "No such file or directory" }
            return [{ title: path, path: `${path}/a.mp4` }]
        })
        const files = await readDirectories(["/one", "/offline", "/two"])
        expect(files?.map(f => f.path)).toEqual(["/one/a.mp4", "/two/a.mp4"])
        expect(state.status.items.at(-1)?.message).toContain("/offline")
        expect(state.status.items.at(-1)?.message).not.toContain("[object Object]")
    })

    it("scans as deep as the settings say and skips what they list", async () => {
        getSettings.mockResolvedValue({ scanMaxDepth: 6, scanIgnore: "*sample*\n\n# not a pattern\n  extras  \n" })
        invoke.mockResolvedValue([])
        await readDirectories(["/one", "/two"])
        for (const path of ["/one", "/two"])
            expect(invoke).toHaveBeenCalledWith("load_directory", { path, maxDepth: 6, ignore: ["*sample*", "extras"] }, undefined)
    })

    it("reports success when every folder is readable", async () => {
        invoke.mockResolvedValue([])
        await readDirectories(["/one"])
        expect(state.status.busy).toBe("")
    })
})
