import { describe, expect, it } from "vitest"
import { cleanTitle } from "./cleanTitle"

describe("cleanTitle", () => {
    it("keeps words that merely contain a release tag", () => {
        expect(cleanTitle("Adventure Time").trim()).toBe("Adventure Time")
        expect(cleanTitle("Isaac").trim()).toBe("Isaac")
        expect(cleanTitle("Advanced Placement").trim()).toBe("Advanced Placement")
        expect(cleanTitle("Dvorak").trim()).toBe("Dvorak")
    })
    it("still strips release tags", () => {
        expect(cleanTitle("Spider-Man.2002.1080p.BluRay.x264").trim()).toBe("Spider Man 2002")
        expect(cleanTitle("Movie (2020) [WEB-DL] DV HDR10 AAC").trim()).toBe("Movie 2020")
        expect(cleanTitle("Film.DD5.1.x265.10bit").trim()).toBe("Film")
    })
})
