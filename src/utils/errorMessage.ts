/**
 * Readable text for anything that can be thrown. Rust commands reject with `{ message }`
 * (AppError) or a plain string, and String() of that object is "[object Object]".
 */
export function errorMessage(error: unknown): string {
    if (typeof error === "string") return error
    if (error && typeof error === "object" && "message" in error && typeof error.message === "string")
        return error.message
    return String(error)
}
