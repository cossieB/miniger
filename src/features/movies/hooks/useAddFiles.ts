import { useAction } from "@solidjs/router";
import { addFilesToDatabase } from "../api";
import { updateMetadata } from "~/features/movies/utils/updateMetadata";

export function useAddFiles() {
    const addAction = useAction(addFilesToDatabase)
    
    return async function (files: Parameters<typeof addFilesToDatabase>[0]) {
        const res = await addAction(files.map(f => ({ path: f.path, title: f.title, profileId: f.profileId })))
        if (!res?.length) return;
        await updateMetadata(res)    
    }
}