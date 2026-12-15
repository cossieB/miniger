import {
    BabyIcon, ClapperboardIcon, DramaIcon, FilmIcon, GhostIcon, GraduationCapIcon, HeartIcon, LibraryIcon,
    MusicIcon, PopcornIcon, SparklesIcon, StarIcon, SwordsIcon, TvIcon, VideoIcon
} from "lucide-solid";
import { For, type Component } from "solid-js";
import { Dynamic } from "solid-js/web";
import { DEFAULT_PROFILE_ICON } from "../api";
import styles from "./ProfileIcon.module.css"

/** Icons a profile can use. The key is what is stored in the database. */
export const PROFILE_ICONS = {
    film: FilmIcon,
    tv: TvIcon,
    clapperboard: ClapperboardIcon,
    popcorn: PopcornIcon,
    video: VideoIcon,
    sparkles: SparklesIcon,
    swords: SwordsIcon,
    ghost: GhostIcon,
    drama: DramaIcon,
    baby: BabyIcon,
    music: MusicIcon,
    graduation: GraduationCapIcon,
    library: LibraryIcon,
    heart: HeartIcon,
    star: StarIcon,
} satisfies Record<string, Component<{ size?: number }>>

export type ProfileIconName = keyof typeof PROFILE_ICONS

export function ProfileIcon(props: { name: string, size?: number }) {
    const icon = () => PROFILE_ICONS[props.name as ProfileIconName] ?? PROFILE_ICONS[DEFAULT_PROFILE_ICON]
    return <Dynamic component={icon()} size={props.size ?? 16} />
}

export function ProfileIconPicker(props: { value: string, onChange: (icon: ProfileIconName) => void }) {
    return (
        <div class={styles.picker} role="radiogroup" aria-label="Icon">
            <For each={Object.keys(PROFILE_ICONS) as ProfileIconName[]}>
                {name =>
                    <button
                        type="button"
                        role="radio"
                        aria-checked={props.value === name}
                        aria-label={name}
                        title={name}
                        classList={{ [styles.selected]: props.value === name }}
                        onclick={() => props.onChange(name)}
                    >
                        <ProfileIcon name={name} size={18} />
                    </button>
                }
            </For>
        </div>
    )
}
