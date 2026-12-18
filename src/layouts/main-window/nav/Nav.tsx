import { state } from "~/state"
import { ParentNode } from "./ParentNode"
import { LinkNode } from "./LinkNode"
import { enc } from "~/utils/encodeDecode"
import { CameraIcon, CopyIcon, DramaIcon, FileQuestionMarkIcon, FilmIcon, ListVideoIcon, SearchIcon, TagIcon } from "lucide-solid"
import { createAsync } from "@solidjs/router"
import { For, Suspense } from "solid-js"
import styles from "~/layouts/main-window/MainWindow.module.css"
import { getTags } from "~/features/tags/api"
import { getProfileStudios } from "~/features/studios/api"
import { getPlaylists } from "~/features/playlists/api"
import { ProfileSwitcher } from "./ProfileSwitcher"

export function Nav() {
    const tags = createAsync(() => getTags())
    const studios = createAsync(() => getProfileStudios())
    const playlists = createAsync(() => getPlaylists())
    const profileName = () => state.profile.active()?.name ?? "Movies"
    return (
        <nav
            class={`${styles.tree} scrollable`}
            style={{ 
                width: state.tree.width + "px",
            }}
        >
            <ProfileSwitcher />
            <ul id="tree-root">
                <ParentNode label={profileName()}>
                    <LinkNode label={`All ${profileName()}`} href="/movies" icon={<FilmIcon />} />
                    <LinkNode label="Inaccessible" href="/movies/inaccessible" icon={<FileQuestionMarkIcon />} />
                    <LinkNode label="Duplicates" href="/movies/duplicates" icon={<CopyIcon />} />
                    <ParentNode label="Auto Playlists">
                        <LinkNode label="Manage" href="/playlists" icon={<ListVideoIcon />} />
                        <Suspense>
                            <For each={playlists.latest}>
                                {p => <LinkNode label={p.name} href={`/movies/playlists/${p.playlistId}`} icon={<ListVideoIcon />} />}
                            </For>
                        </Suspense>
                    </ParentNode>

                    <ParentNode label="Tags">
                        <Suspense>
                            <For each={tags.latest}>
                                {tag =>
                                    <LinkNode
                                        label={tag.tag}
                                        href={`/movies/tags/${encodeURIComponent(tag.tag)}`}
                                        icon={<TagIcon />}
                                    />}
                            </For>
                        </Suspense>
                    </ParentNode>

                    <ParentNode label="Studios">
                        <Suspense>
                            <For each={studios.latest}>
                                {studio =>
                                    <LinkNode
                                        label={studio.name}
                                        href={`/movies/studios/${enc({ display: studio.name, id: studio.studioId! })}`}
                                        icon={<CameraIcon />}
                                    />}
                            </For>
                        </Suspense>
                    </ParentNode>
                </ParentNode>
                <LinkNode label="Actors" href="/actors" icon={<DramaIcon />} />
                <LinkNode label="Studios" href="/studios" icon={<CameraIcon />} />
                <LinkNode label="Search" href="/search" icon={<SearchIcon />} />
            </ul>
        </nav>
    )
}

