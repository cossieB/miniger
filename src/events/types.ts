/** Payload of the `status` event, sent by the backend and by secondary windows to the main window. */
export type StatusKind = "progress" | "info" | "warning" | "error"

export type StatusEvent = {
    kind: StatusKind
    message: string
}

export type DropPayload = {
    paths: string[];
    position: {
        x: number;
        y: number;
    }
}
