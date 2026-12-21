// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { deleteShortcut, isDeleteKey, isTypingInField } from "./deleteShortcut";

/** A key press as it arrives at a list: it bubbles up from `target`. */
function press(init: KeyboardEventInit, target: HTMLElement = document.body) {
    let event!: KeyboardEvent
    target.addEventListener("keydown", e => { event = e }, { once: true })
    target.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, ...init }))
    return event
}

describe("delete shortcuts", () => {
    it("Delete takes the selection out of the database, Shift + Delete trashes the files", () => {
        expect(deleteShortcut(press({ key: "Delete" }))).toBe("database")
        expect(deleteShortcut(press({ key: "Delete", shiftKey: true }))).toBe("trash")
    })

    it("ignores other keys, and Delete combined with Ctrl, Alt or Meta", () => {
        expect(deleteShortcut(press({ key: "a" }))).toBeNull()
        expect(deleteShortcut(press({ key: "Escape" }))).toBeNull()
        for (const mod of ["ctrlKey", "altKey", "metaKey"])
            expect(deleteShortcut(press({ key: "Delete", [mod]: true }))).toBeNull()
    })

    it("does not keep asking while the key is held down", () => {
        expect(deleteShortcut(press({ key: "Delete", repeat: true }))).toBeNull()
    })

    it("leaves Delete alone while a cell or field is being edited", () => {
        for (const tag of ["input", "textarea", "select"]) {
            const field = document.body.appendChild(document.createElement(tag))
            expect(deleteShortcut(press({ key: "Delete" }, field))).toBeNull()
            field.remove()
        }
        const editable = document.body.appendChild(document.createElement("div"))
        editable.setAttribute("contenteditable", "true")
        const inner = editable.appendChild(document.createElement("span"))
        expect(deleteShortcut(press({ key: "Delete" }, inner))).toBeNull()
        editable.remove()
    })

    it("still works when a checkbox in a table row has focus", () => {
        const box = document.body.appendChild(document.createElement("input"))
        box.type = "checkbox"
        expect(isTypingInField(box)).toBe(false)
        expect(deleteShortcut(press({ key: "Delete" }, box))).toBe("database")
        box.remove()
    })

    it("treats fn + Backspace as Delete on a Mac only", () => {
        expect(isDeleteKey({ key: "Backspace" }, true)).toBe(true)
        expect(isDeleteKey({ key: "Backspace" }, false)).toBe(false)
        expect(isDeleteKey({ key: "Delete" }, false)).toBe(true)
    })
})
