import { createMemo, For, type JSXElement, Show, createSignal } from "solid-js";
import { createStore, unwrap } from "solid-js/store";
import { createAsync, useAction, useNavigate, useSearchParams } from "@solidjs/router";
import { XIcon } from "lucide-solid";
import { ActorSelector } from "~/features/actors/components/ActorSelector";
import { getActors } from "~/features/actors/api";
import { type TActor } from "~/datatypes";
import { Tags } from "~/components/tables/TagsCell";
import { getTags } from "~/features/tags/api";
import { getProfileStudios } from "~/features/studios/api";
import { cleanFilmFilters, encodeFilmFilters } from "~/features/movies/utils/searchParamsUtils";
import { getPlaylists, savePlaylist } from "~/features/playlists/api";
import type { FilmFilters } from "~/repositories/filmsRepository";
import { withViewTransition } from "~/utils/withViewTransition";
import { state as appState } from "~/state";
import styles from "./Search.module.css";

// kept outside the component so a search survives navigating away and back
const draft = createStore<FilmFilters>({})

/** `/search` builds a search; `/search?playlist=id` edits a saved auto playlist */
export function Search(props: { children?: JSXElement }) {
    const [params] = useSearchParams()
    const playlists = createAsync(() => getPlaylists())
    const editing = createMemo(() => playlists.latest?.find(p => p.playlistId === Number(params.playlist)))
    return (
        <Show when={params.playlist} fallback={<SearchForm store={draft} />}>
            <Show when={editing()} keyed>
                {p => <SearchForm store={createStore<FilmFilters>(structuredClone(unwrap(p.criteria)))} playlist={p} />}
            </Show>
        </Show>
    )
}

function SearchForm(props: {
    store: typeof draft
    playlist?: { playlistId: number, name: string }
}) {
    const [filters, setFilters] = props.store
    const navigate = useNavigate()
    const tags = createAsync(() => getTags(), { initialValue: [] })
    const studios = createAsync(() => getProfileStudios(), { initialValue: [] })
    const allActors = createAsync(() => getActors(), { initialValue: [] })
    const save = useAction(savePlaylist)
    const [showActors, setShowActors] = createSignal(false)
    const [name, setName] = createSignal(props.playlist?.name ?? "")

    const actors = () => (allActors() as TActor[]).filter(a => filters.actorIds?.includes(a.actorId))
    const selectedTags = () => filters.tags ?? []
    const criteria = () => cleanFilmFilters({ ...filters })
    const empty = () => Object.keys(criteria()).every(k => k === "match" || k === "tagMatch")

    const input = (key: keyof FilmFilters, label: string, type: "date" | "number" | "text") => (
        <label>
            {label}
            <input
                type={type}
                min={type === "number" ? 0 : undefined}
                value={(filters[key] as string | number | undefined) ?? ""}
                onInput={e => {
                    const v = e.currentTarget.value
                    setFilters({ [key]: v === "" ? undefined : type === "number" ? Number(v) : v })
                }}
            />
        </label>
    )

    const select = (key: keyof FilmFilters, label: string, options: [string, string][], numeric = false) => (
        <label>
            {label}
            <select onChange={e => {
                const v = e.currentTarget.value
                setFilters({ [key]: v === "" ? undefined : numeric ? Number(v) : v })
            }}>
                <option value="">Any</option>
                <For each={options}>
                    {([value, text]) => <option value={value} selected={String(filters[key] ?? "") === value}>{text}</option>}
                </For>
            </select>
        </label>
    )

    const MatchSwitch = (p: { key: "match" | "tagMatch", label: string }) => (
        <div class={styles.switch} role="radiogroup" aria-label={p.label}>
            <span>{p.label}</span>
            <For each={["all", "any"] as const}>
                {v => <button
                    type="button"
                    role="radio"
                    aria-checked={(filters[p.key] ?? "all") === v}
                    onClick={() => setFilters({ [p.key]: v })}
                >{v}</button>}
            </For>
        </div>
    )

    const stars: [string, string][] = [1, 2, 3, 4, 5].map(n => [String(n), "★".repeat(n)])

    return (
        <div class={`scrollable ${styles.container}`}>
            <h1 class={styles.title}>
                {props.playlist ? `Edit ${props.playlist.name}` : `Search ${appState.profile.active()?.name ?? "Movies"}`}
            </h1>
            <MatchSwitch key="match" label="Match these criteria:" />

            <div class={styles.grid}>
                <fieldset class={styles.wide}>
                    <legend>Cast and studio</legend>
                    <div>
                        <button type="button" class={styles.actionButton} onClick={() => setShowActors(true)}>Select actors</button>
                        <span>{new Intl.ListFormat(undefined, { type: "conjunction" }).format(actors().map(a => a.name))}</span>
                    </div>
                    {select("studioId", "Studio", studios().map(s => [String(s.studioId), s.name]), true)}
                </fieldset>

                <fieldset class={styles.wide}>
                    <legend>Tags</legend>
                    <MatchSwitch key="tagMatch" label="Film needs these tags:" />
                    <div class={styles.tagsDisplay}>
                        <For each={selectedTags()}>
                            {tag => <div style={{ "view-transition-name": `--tag-${tag}` }}>
                                <span>{tag}</span>
                                <button type="button" aria-label={`Remove ${tag}`} onClick={() => withViewTransition(() =>
                                    setFilters({ tags: selectedTags().filter(t => t !== tag) }))}>
                                    <XIcon size={16} />
                                </button>
                            </div>}
                        </For>
                    </div>
                    <Tags
                        onClick={tag => withViewTransition(() => setFilters({ tags: [...selectedTags(), tag] }))}
                        tags={tags().filter(t => !selectedTags().includes(t.tag)).map(t => t.tag)}
                    />
                </fieldset>

                <fieldset>
                    <legend>Rating</legend>
                    {select("minRating", "At least", stars, true)}
                    {select("maxRating", "At most", stars, true)}
                </fieldset>
                <fieldset>
                    <legend>Release date</legend>
                    {input("afterDate", "From", "date")}
                    {input("beforeDate", "To", "date")}
                </fieldset>
                <fieldset>
                    <legend>Date added</legend>
                    {input("addedAfter", "From", "date")}
                    {input("addedBefore", "To", "date")}
                    {input("addedWithinDays", "In the last (days)", "number")}
                </fieldset>
                <fieldset>
                    <legend>File</legend>
                    {input("minDuration", "Min length (minutes)", "number")}
                    {input("maxDuration", "Max length (minutes)", "number")}
                    {input("minSize", "Min size (MB)", "number")}
                    {input("maxSize", "Max size (MB)", "number")}
                    {select("resolution", "Minimum resolution", [["720", "720p"], ["1080", "1080p"], ["2160", "4K"]])}
                    {input("videoCodec", "Video codec (h264, hevc)", "text")}
                    {input("audioCodec", "Audio codec (aac, ac3)", "text")}
                    {input("extension", "File type (mkv, mp4)", "text")}
                </fieldset>
            </div>

            <Show when={showActors()}>
                <ActorSelector
                    allowAddActor={false}
                    close={() => setShowActors(false)}
                    handleSubmit={chosen => {
                        setShowActors(false)
                        setFilters({ actorIds: chosen.map(a => a.actorId) })
                    }}
                    initialActors={actors()}
                />
            </Show>

            <div class={styles.footer}>
                <button type="button" class={styles.submitBtn} disabled={empty()}
                    onClick={() => navigate("/movies/search?" + encodeFilmFilters(criteria()))}>
                    Search
                </button>
                <input type="text" aria-label="Playlist name" placeholder="Playlist name"
                    value={name()} onInput={e => setName(e.currentTarget.value)} />
                <button type="button" class={styles.actionButton} disabled={empty() || !name().trim()}
                    onClick={async () => {
                        await save({
                            playlistId: props.playlist?.playlistId,
                            profileId: appState.profile.activeId,
                            name: name().trim(),
                            criteria: criteria()
                        })
                        navigate("/playlists")
                    }}>
                    {props.playlist ? "Save changes" : "Save as auto playlist"}
                </button>
                <Show when={!props.playlist}>
                    <button type="button" class={styles.actionButton}
                        onClick={() => setFilters(Object.fromEntries(Object.keys(filters).map(k => [k, undefined])))}>
                        Clear
                    </button>
                </Show>
            </div>
        </div>
    )
}
