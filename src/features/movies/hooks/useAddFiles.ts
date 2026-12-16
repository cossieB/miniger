import { useAction } from "@solidjs/router";
import { addFilesToDatabase } from "../api";
import { updateMetadata } from "~/features/movies/utils/updateMetadata";

export function useAddFiles() {
    const addAction = useAction(addFilesToDatabase)
    
    /** Resolves to false when the files were added but reading their metadata failed (the status says why). */
    return async function (files: Parameters<typeof addFilesToDatabase>[0]): Promise<boolean> {
        const res = await addAction(files.map(f => ({ path: f.path, title: f.title, profileId: f.profileId })))
        if (!res?.length) return true;
        return await updateMetadata(res)
    }
}