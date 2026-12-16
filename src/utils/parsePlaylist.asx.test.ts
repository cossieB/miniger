import { describe, expect, it } from "vitest"
import { parsePlaylistContent } from "./parsePlaylist"

describe("ASX parsing", () => {
    it("reads what the Rust ASX writer produces (spaces around =, escaped &)", () => {
        const asx = '<ASX version = "3.0">\n<Entry><Ref href = "C:\\Movies\\Tom &amp; Jerry.mp4"/></Entry>\n</ASX>'
        expect(parsePlaylistContent(asx, "list.asx")).toEqual(["C:\\Movies\\Tom & Jerry.mp4"])
    })
})
