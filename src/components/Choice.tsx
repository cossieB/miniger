import { For } from "solid-js"
import type { Choice as ChoiceOption } from "~/features/settings/options"

/** A dropdown over a typed list of choices, so a number stays a number. */
export function Choice<T extends string | number>(props: {
    value: T
    options: readonly ChoiceOption<T>[]
    onChange: (value: T) => void
    label?: string
    disabled?: boolean
}) {
    return (
        <select
            aria-label={props.label}
            disabled={props.disabled}
            onchange={e => {
                const raw = e.currentTarget.value
                const choice = props.options.find(option => String(option.value) === raw)
                if (choice) props.onChange(choice.value)
            }}
        >
            <For each={props.options}>
                {option =>
                    <option value={String(option.value)} selected={option.value === props.value}>
                        {option.label}
                    </option>
                }
            </For>
        </select>
    )
}
