// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot } from "solid-js";
import { createCellEditing, editCell, EDITABLE_CELL, neighbourCell, stopEditing } from "./editing";

/** A table of rows of cells; a cell id of `null` is a cell that can't be edited. */
function tableOf(rows: (string | null)[][]) {
    document.body.innerHTML = `<table><tbody>${rows.map(row =>
        `<tr>${row.map(id => `<td><div ${id ? `${EDITABLE_CELL}="${id}"` : ""}></div></td>`).join("")}</tr>`).join("")
    }</tbody></table>`
    return (id: string) => document.querySelector<HTMLElement>(`[${EDITABLE_CELL}="${id}"]`)!
}

describe("moving between editable cells", () => {
    it("goes to the next cell in the row, and the previous one with Shift + Tab", () => {
        const cell = tableOf([["a1", "a2", "a3"]])
        expect(neighbourCell(cell("a1"), 1)).toBe("a2")
        expect(neighbourCell(cell("a2"), 1)).toBe("a3")
        expect(neighbourCell(cell("a3"), -1)).toBe("a2")
    })

    it("continues on the next row after the last cell of a row, and back to the one before", () => {
        const cell = tableOf([["a1", "a2"], ["b1", "b2"]])
        expect(neighbourCell(cell("a2"), 1)).toBe("b1")
        expect(neighbourCell(cell("b1"), -1)).toBe("a2")
    })

    it("stops at the first and the last cell", () => {
        const cell = tableOf([["a1", "a2"], ["b1", "b2"]])
        expect(neighbourCell(cell("a1"), -1)).toBeUndefined()
        expect(neighbourCell(cell("b2"), 1)).toBeUndefined()
    })

    it("skips cells that can't be edited", () => {
        const cell = tableOf([["a1", null, "a3"], [null, "b2", null]])
        expect(neighbourCell(cell("a1"), 1)).toBe("a3")
        expect(neighbourCell(cell("a3"), 1)).toBe("b2")
        expect(neighbourCell(cell("b2"), -1)).toBe("a3")
    })

    it("only looks at the table the cell is in", () => {
        document.body.innerHTML = `
            <table id="one"><tr><td><div ${EDITABLE_CELL}="x1"></div></td></tr></table>
            <table id="two"><tr><td><div ${EDITABLE_CELL}="y1"></div></td><td><div ${EDITABLE_CELL}="y2"></div></td></tr></table>`
        const y1 = document.querySelector<HTMLElement>(`[${EDITABLE_CELL}="y1"]`)!
        const x1 = document.querySelector<HTMLElement>(`[${EDITABLE_CELL}="x1"]`)!
        expect(neighbourCell(y1, -1)).toBeUndefined()
        expect(neighbourCell(x1, 1)).toBeUndefined()
    })

    it("has no neighbour for something that is not in a table", () => {
        document.body.innerHTML = `<div ${EDITABLE_CELL}="lonely"></div>`
        expect(neighbourCell(document.querySelector<HTMLElement>(`[${EDITABLE_CELL}]`)!, 1)).toBeUndefined()
    })
})

describe("which cell is being edited", () => {
    beforeEach(() => stopEditing())

    it("is one cell at a time, found by its id", () => {
        createRoot(dispose => {
            const a = createCellEditing("1_title")
            const b = createCellEditing("1_studio")
            expect([a.editing(), b.editing()]).toEqual([false, false])
            a.start()
            expect([a.editing(), b.editing()]).toEqual([true, false])
            b.start()
            expect([a.editing(), b.editing()]).toEqual([false, true])
            dispose()
        })
    })

    it("is still the same cell after the table has built it again", () => {
        createRoot(dispose => {
            createCellEditing("1_title").start()
            // the old cell is gone and a new one with the same id takes its place
            expect(createCellEditing("1_title").editing()).toBe(true)
            dispose()
        })
    })

    it("ignores a cell that has been removed, even if a new cell has taken its id", () => {
        let removedCell!: ReturnType<typeof createCellEditing>
        const disposeOld = createRoot(dispose => {
            removedCell = createCellEditing("2_title")
            return dispose
        })
        createRoot(dispose => {
            // the table builds a new cell for the same row and column, which is the one being edited
            const newCell = createCellEditing("2_title")
            newCell.start()
            disposeOld()
            // the old cell's input is removed and the browser blurs it: it asks to stop editing
            removedCell.stop()
            expect(newCell.editing()).toBe(true)
            dispose()
        })
    })

    it("lets a cell that finishes late end only its own editing", () => {
        createRoot(dispose => {
            const first = createCellEditing("1_title")
            const second = createCellEditing("1_studio")
            first.start()
            second.start()
            first.stop() // the first one's save finished after the second one began
            expect(second.editing()).toBe(true)
            second.stop()
            expect(second.editing()).toBe(false)
            dispose()
        })
    })
})

describe("editing a cell from elsewhere", () => {
    afterEach(() => {
        stopEditing()
        vi.restoreAllMocks()
    })

    it("starts it and scrolls it into view", () => {
        const cell = tableOf([["a1", "a2"]])
        cell("a2").scrollIntoView = vi.fn()
        vi.stubGlobal("requestAnimationFrame", (callback: () => void) => callback())
        createRoot(dispose => {
            editCell("a2")
            expect(createCellEditing("a2").editing()).toBe(true)
            dispose()
        })
        expect(cell("a2").scrollIntoView).toHaveBeenCalledWith({ block: "nearest", inline: "nearest" })
        vi.unstubAllGlobals()
    })

    it("still starts a cell that isn't drawn yet", () => {
        tableOf([["a1"]])
        vi.stubGlobal("requestAnimationFrame", (callback: () => void) => callback())
        createRoot(dispose => {
            expect(() => editCell("not-drawn")).not.toThrow()
            expect(createCellEditing("not-drawn").editing()).toBe(true)
            dispose()
        })
        vi.unstubAllGlobals()
    })
})
