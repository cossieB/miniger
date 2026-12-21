/** Keys that are not for deleting when they are typed into a field. */
const NOT_TEXT_INPUTS = ["checkbox", "radio", "button", "submit", "reset", "range", "color", "file", "image"]

/** `Delete`, plus fn+Backspace on a Mac, whose keyboards have no Delete key. */
export function isDeleteKey(e: Pick<KeyboardEvent, "key">, mac = typeof navigator !== "undefined" && /mac/i.test(navigator.platform)) {
    return e.key === "Delete" || (mac && e.key === "Backspace")
}

/** Whether the key press is going into something that takes text, such as a cell being edited. */
export function isTypingInField(target: EventTarget | null) {
    if (!(target instanceof HTMLElement)) return false
    const field = target.closest("input, textarea, select, [contenteditable]")
    if (!field) return false
    if (field instanceof HTMLInputElement) return !NOT_TEXT_INPUTS.includes(field.type)
    return field.getAttribute("contenteditable") !== "false"
}

/**
 * What a key press asks for in a list of films: `Delete` takes the selection out of the database,
 * `Shift + Delete` moves the files to the trash. `null` when it asks for neither.
 */
export function deleteShortcut(e: KeyboardEvent): "database" | "trash" | null {
    // holding the key down must not keep asking, and Ctrl/Alt/Meta + Delete belong to other things
    if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return null
    if (!isDeleteKey(e) || isTypingInField(e.target)) return null
    return e.shiftKey ? "trash" : "database"
}
