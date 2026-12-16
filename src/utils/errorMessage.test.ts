import { describe, expect, it } from "vitest"
import { errorMessage } from "./errorMessage"

describe("errorMessage", () => {
    it("reads the message of Rust AppError objects", () => {
        expect(errorMessage({ message: "ffprobe is not installed" })).toBe("ffprobe is not installed")
    })
    it("handles strings, Errors and unknown values", () => {
        expect(errorMessage("plain")).toBe("plain")
        expect(errorMessage(new Error("boom"))).toBe("boom")
        expect(errorMessage(42)).toBe("42")
        expect(errorMessage(null)).toBe("null")
    })
})
