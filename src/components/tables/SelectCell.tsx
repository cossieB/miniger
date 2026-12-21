import { createAsync } from "@solidjs/router";
import { splitProps, createSignal, createEffect, Show, For, type ComponentProps, createMemo } from "solid-js";
import { TABLE_CELL_HEIGHT, TABLE_HEADER_HEIGHT } from "~/constants";
import clickOutside from "~/lib/clickOutside";
import { useCellContext } from "~/utils/createTable";
import { createCellEditing, EDITABLE_CELL, tabFrom } from "./editing";
import styles from "./SelectCell.module.css";
import { ChevronDownIcon, Loader } from "lucide-solid";

false && clickOutside

export type SelectOption = { label: string; value: string } | string;

export type SelectCellProps = {
    options: SelectOption[];
    onUpdate: (val: string) => Promise<void>;
    initialValue?: string | number
} & Omit<ComponentProps<"select">, "onChange" | "onBlur">;

export function SelectCell(props: SelectCellProps) {
    const [local, selectProps] = splitProps(props, ["options", "onUpdate"]);

    const cell = useCellContext<string>();
    const editing = createCellEditing(cell.id)
    const edit = editing.editing
    const setEdit = (on: boolean) => on ? editing.start() : editing.stop()
    const [loading, setLoading] = createSignal(false);
    const [value, setValue] = createSignal(String(props.initialValue ?? ""))

    let wrapperRef!: HTMLDivElement;
    let selectRef!: HTMLSelectElement;
    let isCancelled = false;

    const normalizedOptions = createMemo(() =>
        local.options.map(opt =>
            typeof opt === "string" ? { label: opt, value: opt } : opt
        )
    );

    const currentLabel = createMemo(() => {
        return normalizedOptions().find(opt => String(opt.value) === value())?.label;
    });
    
    createEffect(() => setValue(String(props.initialValue ?? "")))

    createEffect(() => {
        if (edit()) {
            isCancelled = false;
            setTimeout(() => {
                selectRef?.focus();
                // a cell that was tabbed into takes the keyboard: arrows change it, Tab moves on
                if (editing.viaKeyboard()) return;
                try {
                    selectRef?.showPicker();
                } catch {
                    // the browser only opens it for a click or key press; the focused select still works
                }
            }, 0);
        }
    });

    const handleSave = async () => {
        if (isCancelled || loading()) return;

        const newValue = selectRef.value;

        if (newValue === value()) return
        try {
            setLoading(true);
            setValue(newValue)
            await local.onUpdate(newValue);
        } 
        catch (error) {
            setValue(String(value()))
            console.error("Failed to commit select cell update:", error);
        } 
        finally {
            setLoading(false);
        }

        // a cell edited with the keyboard stays open, so the next arrow key or Tab still reaches it
        if (!editing.viaKeyboard()) setEdit(false);
    };

    return (
        <div
            ref={wrapperRef}
            {...{ [EDITABLE_CELL]: cell.id }}
            class={styles.cellWrapper}
            style={{
                width: `${cell.column.getSize()}px`,
                height: `${TABLE_CELL_HEIGHT}px`,
                "scroll-margin-top": `${TABLE_HEADER_HEIGHT}px`
            }}
            use:clickOutside={() => {
                setEdit(false)
            }}
        >
            <Show
                when={edit()}
                fallback={
                    <button
                        type="button"
                        class={styles.triggerButton}
                        classList={{ [styles.isLoading]: loading() }}
                        onDblClick={() => setEdit(true)}
                        title="Double click to edit"
                    >
                        <span class={styles.triggerText}>
                            {currentLabel() ?? "—"}
                        </span>
                        <Show when={loading()} fallback={
                            <ChevronDownIcon class={styles.iconChevronHover} />
                        }>
                            <Loader class={styles.iconSpinner} />
                        </Show>
                    </button>
                }
            >
                <div class={`${styles.selectWrapper}`}>
                    <select
                        {...selectProps}
                        value={value()}
                        ref={selectRef}
                        disabled={loading() || selectProps.disabled}
                        class={selectProps.class}
                        onChange={handleSave}
                        onKeyDown={e => {
                            if (e.key === "Escape") {
                                isCancelled = true;
                                setEdit(false);
                            }
                            if (e.key === "Tab")
                                tabFrom(e, wrapperRef, handleSave, () => setEdit(false))
                        }}
                    >
                        <option value="">Unknown</option>
                        <For each={normalizedOptions()}>
                            {option => (
                                <option
                                    value={option.value}
                                    selected={String(option.value) === value()}
                                >
                                    {option.label}
                                </option>
                            )}
                        </For>
                    </select>
                </div>
            </Show>
        </div>
    );
}

type AsyncSelectCellProps<T> = {
    getOptions: () => Promise<T[]>;
    normalize: (item: T) => { label: string; value: string };
    onUpdate: (val: string) => Promise<void>;
    initialValue?: string | number
} & Omit<ComponentProps<"select">, "options" | "onChange" | "onBlur">;

export function AsyncSelectCell<T>(props: AsyncSelectCellProps<T>) {
    const [local, selectProps] = splitProps(props, ["getOptions", "normalize", "onUpdate"]);

    const rawOptions = createAsync(() => local.getOptions(), { initialValue: [] });

    const normalizedOptions = createMemo(() => {
        const options = rawOptions();
        if (!options) return [];
        return options.map(local.normalize);
    });

    return (
        <SelectCell
            options={normalizedOptions()}
            onUpdate={local.onUpdate}
            disabled={!rawOptions()}
            initialValue={props.initialValue}
            {...selectProps}
        />
    );
}

