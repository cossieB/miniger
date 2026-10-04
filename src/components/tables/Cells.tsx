import { createEffect, createSignal, Show, type ComponentProps, splitProps, type JSX } from "solid-js"
import { TABLE_CELL_HEIGHT } from "~/constants"
import { useCellContext } from "~/utils/createTable"
import styles from "./Cells.module.css"
import { state } from "~/state"

type Props = {
    onUpdate: (val: string) => Promise<void>
} & ComponentProps<"input">

export function TextCell(props: Props) {
    const [local, inputProps] = splitProps(props, ["onUpdate"])

    const cell = useCellContext<string>()
    const [edit, setEdit] = createSignal(false)
    const [loading, setLoading] = createSignal(false)
    const [value, setValue] = createSignal(cell.getValue())
    let inputRef!: HTMLInputElement
    let isCancelled = false

    createEffect(() => {
        if (edit()) {
            isCancelled = false
            inputRef.focus()
            inputRef.select()
        }
    })
    createEffect(() => setValue(cell.getValue()))
    const handleSave = async () => {
        if (isCancelled || loading()) return
        const oldVal = cell.getValue()
        const newValue = inputRef.value

        if (newValue == oldVal) return
        try {
            setLoading(true)
            await local.onUpdate(newValue)
        }
        catch (error) {
            console.error(error)
            state.status.setStatus(String(error))
            setValue(oldVal)
        }
        finally {
            setLoading(false)
        }

        setEdit(false)
    }
    return (
        <div
            class={styles.cellWrapper}
            classList={{[styles.loading]: loading()}}
            style={{
                width: `${cell.column.getSize()}px`,
                height: `${TABLE_CELL_HEIGHT}px`
            }}
            onDblClick={() => setEdit(true)}
        >
            <Show
                when={edit()}
                fallback={
                    <button
                        class={`${styles.triggerButton} ${inputProps.type === "number" ? styles.isNumber : ""}`}
                    >
                        <span class={styles.textValue}>
                            {value()}
                        </span>
                    </button>
                }
            >
                <input
                    {...inputProps}
                    ref={inputRef}
                    value={value()}
                    oninput={e => setValue(e.currentTarget.value)}
                    disabled={loading()}
                    class={styles.textInput}
                    onBlur={handleSave}
                    onKeyDown={e => {
                        if (e.key === "Enter") {
                            inputRef.blur()
                        }
                        if (e.key === "Escape") {
                            isCancelled = true
                            setEdit(false)
                        }
                    }}
                />
            </Show>
        </div>
    )
}

export function LockedCell(props: { value?: string | null, class?: string, style?: JSX.CSSProperties }) {
    const cell = useCellContext<string>()
    return (
        <div
            class={`${styles.lockedCell} ${props.class ?? ""}`}
            style={{
                ...props.style,
                height: `${TABLE_CELL_HEIGHT}px`,
                width: cell.column.getSize() + "px"
            }}
        >
            {props.value ?? cell.getValue()}
        </div>
    )
}