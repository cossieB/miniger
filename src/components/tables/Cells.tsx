import { createEffect, createSignal, Show, type ComponentProps, splitProps, type JSX } from "solid-js"
import { TABLE_CELL_HEIGHT, TABLE_HEADER_HEIGHT } from "~/constants"
import { useCellContext } from "~/utils/createTable"
import styles from "./Cells.module.css"
import { state } from "~/state"
import { createCellEditing, EDITABLE_CELL, tabFrom } from "./editing"

type Props = {
    onUpdate: (val: string) => Promise<void>
} & ComponentProps<"input">

export function TextCell(props: Props) {
    const [local, inputProps] = splitProps(props, ["onUpdate"])

    const cell = useCellContext<string>()
    const editing = createCellEditing(cell.id)
    const edit = editing.editing
    const setEdit = (on: boolean) => on ? editing.start() : editing.stop()
    const [loading, setLoading] = createSignal(false)
    const [value, setValue] = createSignal(cell.getValue())
    let wrapperRef!: HTMLDivElement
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

        if (newValue == oldVal) {
            // nothing to save, so there is nothing to wait for either
            setEdit(false)
            return
        }
        try {
            setLoading(true)
            await local.onUpdate(newValue)
        }
        catch (error) {
            console.error(error)
            state.status.error(String(error))
            setValue(oldVal)
        }
        finally {
            setLoading(false)
        }

        setEdit(false)
    }
    return (
        <div
            ref={wrapperRef}
            {...{ [EDITABLE_CELL]: cell.id }}
            class={styles.cellWrapper}
            classList={{[styles.loading]: loading()}}
            style={{
                width: `${cell.column.getSize()}px`,
                height: `${TABLE_CELL_HEIGHT}px`,
                "scroll-margin-top": `${TABLE_HEADER_HEIGHT}px`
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
                        if (e.key === "Tab")
                            tabFrom(e, wrapperRef, handleSave, () => setEdit(false))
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