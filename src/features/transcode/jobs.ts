import videoExtensions from "~/videoExtensions.json"

const EXTENSIONS = new Set(videoExtensions.map(extension => extension.toLowerCase()))

/** Where the file name starts, and where its extension does (-1 when it has none). */
function nameParts(path: string) {
    const nameStart = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\")) + 1
    const dot = path.lastIndexOf(".")
    // a dot at the very start of the name (".mp4") or in a folder name is not an extension
    return { nameStart, dot: dot > nameStart ? dot : -1 }
}

export function isVideoPath(path: string) {
    const { dot } = nameParts(path)
    return dot >= 0 && EXTENSIONS.has(path.slice(dot + 1).toLowerCase())
}

/** The converted file goes next to the original, with `_new` before the extension. */
export function destinationFor(src: string) {
    const { dot } = nameParts(src)
    return dot < 0 ? src + "_new" : src.slice(0, dot) + "_new" + src.slice(dot)
}

/** The dropped videos that aren't in the list yet, each once. */
export function newSources(dropped: string[], listed: string[]) {
    const seen = new Set(listed)
    const result: string[] = []
    for (const path of dropped) {
        if (!isVideoPath(path) || seen.has(path)) continue
        seen.add(path)
        result.push(path)
    }
    return result
}
