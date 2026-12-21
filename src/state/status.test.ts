import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_INFO_TOAST_MS, setInfoToastDuration, status } from "./status";

const toasts = () => status.items.filter(n => n.toast).map(n => n.message)

describe("toast duration", () => {
    beforeEach(() => {
        vi.useFakeTimers()
        status.dismissAll()
        setInfoToastDuration(DEFAULT_INFO_TOAST_MS)
    })
    afterEach(() => {
        status.dismissAll()
        vi.useRealTimers()
    })

    it("fades information after 6 seconds by default, leaving it under the bell", () => {
        status.info("Scan finished")
        vi.advanceTimersByTime(5999)
        expect(toasts()).toEqual(["Scan finished"])
        vi.advanceTimersByTime(1)
        expect(toasts()).toEqual([])
        expect(status.items.map(n => n.message)).toEqual(["Scan finished"])
    })

    it("uses the chosen duration for toasts shown after the change", () => {
        status.info("first")
        setInfoToastDuration(10_000)
        status.info("second")
        vi.advanceTimersByTime(6000)
        expect(toasts()).toEqual(["second"])
        vi.advanceTimersByTime(4000)
        expect(toasts()).toEqual([])
    })

    it("never fades information when the duration is 0", () => {
        setInfoToastDuration(0)
        status.info("stays")
        vi.advanceTimersByTime(60 * 60 * 1000)
        expect(toasts()).toEqual(["stays"])
        status.dismiss(status.items[0].id)
        expect(status.items).toEqual([])
    })

    it("treats a nonsense duration as no fading rather than fading at once", () => {
        setInfoToastDuration(NaN)
        status.info("stays")
        vi.advanceTimersByTime(60_000)
        expect(toasts()).toEqual(["stays"])
    })

    it("always keeps warnings and errors until they are dismissed", () => {
        status.warn("careful")
        status.error("broken")
        vi.advanceTimersByTime(60 * 60 * 1000)
        expect(toasts()).toEqual(["careful", "broken"])
    })
})
