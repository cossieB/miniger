import { For } from "solid-js"

/** Five clickable stars. Clicking the current rating clears it. */
export function StarRating(props: { value: number | null | undefined, onChange(rating: number | null): void }) {
    return (
        <span role="group" aria-label="Rating">
            <For each={[1, 2, 3, 4, 5]}>
                {n => <button
                    type="button"
                    aria-label={`${n} star${n > 1 ? "s" : ""}`}
                    aria-pressed={props.value === n}
                    style={{ background: "none", border: "none", padding: "0 1px", cursor: "pointer", color: "inherit" }}
                    onClick={e => {
                        e.stopPropagation()
                        props.onChange(props.value === n ? null : n)
                    }}
                    onDblClick={e => e.stopPropagation()}
                >
                    {n <= (props.value ?? 0) ? "★" : "☆"}
                </button>}
            </For>
        </span>
    )
}
