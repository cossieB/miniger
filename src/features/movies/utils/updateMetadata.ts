import { invoke } from "@tauri-apps/api/core"
import { sql } from "kysely"
import { db } from "~/kysely/database"
import { state } from "~/state"
import { refetchFilms } from "../api"
import { errorMessage } from "~/utils/errorMessage"

export type FfprobeMetadata = {
    filmId: number,
    metadata: {
        streams: ({
            codec_name: string,
            codec_type: "video",
            width: number,
            height: number
        } | {
            codec_name: string,
            codec_type: "audio",
            width: null,
            height: null
        })[]
        format: {
            duration: string,
            size: string,
            bit_rate: string
        }
    }
}

export async function updateMetadata(videos: {
    filmId: number;
    path: string;
}[]): Promise<boolean> {

    let result: FfprobeMetadata[]
    try {
        result = await invoke("get_metadata", { videos })
    } catch (error) {
        // e.g. "ffprobe is not installed" (Rust rejects with an { message } object)
        console.error(error)
        state.status.setStatus(errorMessage(error))
        return false
    }
    state.status.setStatus("Updating database")
    const arr = result.map(x => ({
        filmId: x.filmId,
        metadata: JSON.stringify({
            ...x.metadata,
            format: {
                duration: Number(x.metadata.format.duration),
                size: Number(x.metadata.format.size),
                bit_rate: Number(x.metadata.format.bit_rate),
            }
        })
    }))
    if (arr.length == 0) {
        state.status.setStatus("✓ Updated metadata", true)
        return true
    }
    try {
        // One self-contained statement per chunk. The old TEMPORARY table lived on a single connection of
        // the plugin's pool, and a failure between CREATE and DROP left it behind, breaking every later run.
        for (let i = 0; i < arr.length; i += CHUNK_SIZE) {
            const rows = sql.join(arr.slice(i, i + CHUNK_SIZE).map(x => sql`(${x.filmId}, ${x.metadata})`))
            await sql`WITH meta(film_id, metadata) AS (VALUES ${rows})
                UPDATE film SET metadata = meta.metadata FROM meta WHERE film.film_id = meta.film_id`.execute(db)
        }
        state.status.setStatus("✓ Updated metadata", true)
        refetchFilms()
        return true
    } catch (error) {
        console.error(error)
        state.status.setStatus("Failure")
        return false
    }
}

const CHUNK_SIZE = 500