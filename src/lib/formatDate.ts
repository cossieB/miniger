export function formatDateForInputElement(date: Date) {
    let year = date.getFullYear();

    let month = `0${date.getMonth() + 1}`;
    if (month.length > 2) month = month.slice(1);

    let day = `0${date.getDate()}`;
    if (day.length > 2) day = day.slice(1);

    return `${year}-${month}-${day}`;
}
export function formatDate(input: Date): string;
export function formatDate(input: string): string
export function formatDate(input: Date | string) {
    if (typeof input == 'string') {
        let date = new Date(input)
        let str = date.toLocaleString("default", { dateStyle: 'long', timeStyle: 'medium' })
        return str
    }
    return input.toLocaleString("default", { dateStyle: 'long', timeStyle: 'medium' })
}

/**
 * SQLite's CURRENT_TIMESTAMP is UTC but carries no time zone ("2026-12-17 09:30:00"),
 * so `new Date` would read it as local time. Returns it formatted in local time.
 */
export function formatDbTimestamp(value: string | null | undefined) {
    if (!value) return ""
    const date = new Date(value.replace(" ", "T") + "Z")
    return isNaN(date.getTime()) ? value : date.toLocaleString("default", {dateStyle: "medium", timeStyle: "medium"})
}