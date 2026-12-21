import { describe, expect, it } from "vitest";
import { destinationFor, isVideoPath, newSources } from "./jobs";

describe("transcode jobs", () => {
    it("recognises videos by extension, whatever the case", () => {
        expect(isVideoPath("D:\\Videos\\clip.MKV")).toBe(true)
        expect(isVideoPath("/home/me/clip.mp4")).toBe(true)
        expect(isVideoPath("/home/me/notes.txt")).toBe(false)
        expect(isVideoPath("/home/me/clip")).toBe(false)
    })

    it("does not mistake a dot in a folder name or a hidden file for an extension", () => {
        expect(isVideoPath("/media/old.mp4/clip")).toBe(false)
        expect(isVideoPath("/media/.mp4")).toBe(false)
    })

    it("saves the converted copy next to the original, with _new before the extension", () => {
        expect(destinationFor("D:\\Videos\\clip.mkv")).toBe("D:\\Videos\\clip_new.mkv")
        expect(destinationFor("/a/b.c/film.final.mp4")).toBe("/a/b.c/film.final_new.mp4")
        expect(destinationFor("/a/b.c/film")).toBe("/a/b.c/film_new")
    })

    it("keeps only new videos from a drop, each once", () => {
        const listed = ["/a/one.mp4"]
        const dropped = ["/a/one.mp4", "/a/two.mkv", "/a/readme.txt", "/a/two.mkv", "/a/three.avi"]
        expect(newSources(dropped, listed)).toEqual(["/a/two.mkv", "/a/three.avi"])
        expect(newSources([], listed)).toEqual([])
    })
})
