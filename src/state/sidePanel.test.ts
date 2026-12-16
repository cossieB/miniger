// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest"
import { sidePanel } from "./sidePanel"

const files = (n: number) => Array.from({ length: n }, (_, i) => ({ title: `t${i}`, path: `/v/${i}.mp4`, rowId: `r${i}` }))
const titles = () => sidePanel.list.map(f => f.title)

describe("side panel selections", () => {
    beforeEach(() => sidePanel.setFiles(files(5)))

    it("deletes only the selected rows", () => {
        sidePanel.selections.add(1)
        sidePanel.selections.add(3)
        sidePanel.selections.deleteSelections()
        expect(titles()).toEqual(["t0", "t2", "t4"])
    })

    it("does not keep stale selections after clear + reload", () => {
        sidePanel.selections.add(0)
        sidePanel.selections.add(1)
        sidePanel.clear()
        sidePanel.setFiles(files(5))
        sidePanel.selections.deleteSelections()   // nothing is selected, so nothing may go
        expect(titles()).toHaveLength(5)
    })

    it("does not keep stale selections after insertAt shifts the rows", () => {
        sidePanel.selections.add(0)
        sidePanel.insertAt(0, [{ title: "new", path: "/v/new.mp4" }])
        sidePanel.selections.deleteSelections()
        expect(titles()).toHaveLength(6)
        expect(sidePanel.list.some(f => f.isSelected)).toBe(false)
    })

    it("does not keep stale selections after shuffle", () => {
        sidePanel.selections.add(2)
        sidePanel.shuffle()
        expect(sidePanel.selections.getAll()).toEqual([])
        expect(sidePanel.list.some(f => f.isSelected)).toBe(false)
    })

    it("ignores out-of-range selects and appends on a negative insert index", () => {
        sidePanel.selections.add(5)
        expect(sidePanel.selections.all.size).toBe(0)
        sidePanel.insertAt(-1, [{ title: "end", path: "/v/end.mp4" }])
        expect(titles().at(-1)).toBe("end")
    })

    it("markDirty ignores unknown rows", () => {
        sidePanel.markDirty("nope")
        expect(sidePanel.list.some(f => f.cantPlay)).toBe(false)
    })
})
