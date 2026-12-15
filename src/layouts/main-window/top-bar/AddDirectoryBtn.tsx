import { addFolderToSidebar, readDirectories } from "~/features/movies/utils/readDirectories";
import { FolderInputIcon, FolderOpenIcon } from "lucide-solid";
import { useAddFiles } from "~/features/movies/hooks/useAddFiles";
import { state } from "~/state";

export function AddDirectoryBtn() {
    return (
        <button
            title="Open Folder"
            onclick={addFolderToSidebar}
        >
            <FolderOpenIcon />
        </button>
    )
}

export function AddDirectoryToDatabase() {
    const addAction = useAddFiles()
    return (
        <button
            title={`Add Folder To "${state.profile.active()?.name ?? "Database"}"`}
            id="add-dir-btn"
            onClick={async () => {
                const files = await readDirectories()
                if (!files) return;
                await addAction(files)                
            }}
        >
            <FolderInputIcon />
        </button>
    )
}