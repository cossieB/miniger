import { createSignal, getOwner, onCleanup } from "solid-js"

/** Marks the element of a cell that can be edited with the keyboard; the value is the cell's id. */
export const EDITABLE_CELL = "data-editable-cell"

/**
 * The cell being edited. It is kept here and not in each cell because a table builds new cells
 * after every save, and a cell that has just been tabbed into has to stay being edited when that
 * happens: it finds out that it is the one from this id.
 */
const [editingCell, setEditingCell] = createSignal<string | null>(null)
/** Whether the cell being edited was reached with the keyboard (Tab) and not with the mouse. */
let reachedByKeyboard = false

/** Whether the cell with this id is being edited, and how to start and stop that. */
export function createCellEditing(id: string) {
    // A table builds new cells after a save, and the browser blurs the old cell's input as it is
    // removed. The old cell has the same id as the new one, so once it is gone it must leave the
    // editing alone, or it would end the editing of the cell that took its place.
    let alive = true
    if (getOwner()) onCleanup(() => { alive = false })

    return {
        editing: () => editingCell() === id,
        /** A cell that was tabbed into takes keyboard input straight away instead of opening a menu. */
        viaKeyboard: () => reachedByKeyboard,
        start: () => {
            reachedByKeyboard = false
            setEditingCell(id)
        },
        // only ends its own editing, so a cell closing late can't end the next cell's
        stop: () => {
            if (alive) setEditingCell(current => (current === id ? null : current))
        },
    }
}

function editableCells(root: ParentNode) {
    return Array.from(root.querySelectorAll<HTMLElement>(`[${EDITABLE_CELL}]`))
}

/**
 * The id of the editable cell after (or before) the one in `from`, in reading order, so the last
 * cell of a row is followed by the first of the next row. `undefined` at either end of the table.
 */
export function neighbourCell(from: HTMLElement, direction: 1 | -1) {
    const table = from.closest("table")
    if (!table) return undefined
    const ids = editableCells(table).map(cell => cell.getAttribute(EDITABLE_CELL))
    const at = ids.indexOf(from.getAttribute(EDITABLE_CELL))
    return at < 0 ? undefined : ids[at + direction] ?? undefined
}

/** Starts editing the cell with this id, and brings it into view if it is off screen. */
export function editCell(id: string) {
    reachedByKeyboard = true
    setEditingCell(id)
    // after the cell has been drawn, which it may only be now: a table is drawn row by row as it scrolls
    requestAnimationFrame(() => {
        editableCells(document).find(cell => cell.getAttribute(EDITABLE_CELL) === id)
            ?.scrollIntoView({ block: "nearest", inline: "nearest" })
    })
}

/**
 * What Tab does in a cell being edited: it saves the cell, then edits the next one, or the one
 * before with Shift. In the last cell it just ends the editing, so it never leaves a person stuck.
 */
export function tabFrom(e: KeyboardEvent, cell: HTMLElement, save: () => unknown, stop: () => void) {
    e.preventDefault()
    const next = neighbourCell(cell, e.shiftKey ? -1 : 1)
    // the cell reads what was typed straight away, so it can be left before the save is done
    void save()
    if (next) editCell(next)
    else stop()
}

/** For tests: nothing is being edited. */
export function stopEditing() {
    reachedByKeyboard = false
    setEditingCell(null)
}
