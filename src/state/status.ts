import { createStore } from "solid-js/store";

export type Severity = "info" | "warning" | "error"
export type Notification = {
    id: number
    severity: Severity
    message: string
    /** still popped up as a toast; otherwise it is only listed under the bell */
    toast: boolean
}

type Status = {
    busy: string
    items: Notification[]
    progress(message: string): void
    info(message: string): void
    warn(message: string): void
    error(message: string): void
    clear(): void
    hide(id: number): void
    hideAll(): void
    dismiss(id: number): void
    dismissAll(): void
}

const INFO_TOAST_MS = 6000
let nextId = 0
const timers = new Map<number, ReturnType<typeof setTimeout>>()

function notify(severity: Severity, message: string) {
    const id = ++nextId
    // whatever was running has produced a result
    setStatus("busy", "")
    // a repeat of the same message moves to the top instead of stacking up
    setStatus("items", items => [
        ...items.filter(n => n.message !== message),
        { id, severity, message, toast: true }
    ].slice(-50))
    // as in VS Code: information fades into the bell, problems stay until dismissed
    if (severity === "info")
        timers.set(id, setTimeout(() => status.hide(id), INFO_TOAST_MS))
}

export const [status, setStatus] = createStore<Status>({
    /** work in progress, shown with a spinner in the status bar */
    busy: "",
    items: [],
    progress: (message: string) => setStatus("busy", message),
    info: (message: string) => notify("info", message),
    warn: (message: string) => notify("warning", message),
    error: (message: string) => notify("error", message),
    /** Ends the progress message. Notifications are left for the user to read. */
    clear: () => setStatus("busy", ""),
    hide: (id: number) => setStatus("items", n => n.id === id, "toast", false),
    hideAll: () => setStatus("items", {}, "toast", false),
    dismiss: (id: number) => {
        clearTimeout(timers.get(id))
        setStatus("items", items => items.filter(n => n.id !== id))
    },
    dismissAll: () => {
        timers.forEach(clearTimeout)
        setStatus("items", [])
    },
})
