/**
 * Converts bytes to gigabytes (GB) with two decimal places.
 * @param bytes - The number of bytes to convert.
 * @returns The weight in gigabytes.
 */
export function bytesToGigabytes(bytes: number): number {
  const bytesInGigabyte = 1024 * 1024 * 1024;
  return Math.round((bytes / bytesInGigabyte) * 100) / 100;
}

export function secondsToTime(s: number): string {
    const pad = (num: number) => num.toString().padStart(2, "0")

    const totalSeconds = Math.floor(s);

    const seconds = totalSeconds % 60;
    const totalMinutes = Math.floor(totalSeconds / 60);
    const minutes = totalMinutes % 60;
    const totalHours = Math.floor(totalMinutes / 60);
    const hours = totalHours % 24;
    const days = Math.floor(totalHours / 24);

    const paddedSeconds = pad(seconds);
    const paddedMinutes = pad(minutes);
    const paddedHours = pad(hours);

    if (days > 0) {
        return `${days}:${paddedHours}:${paddedMinutes}:${paddedSeconds}`;
    }
    else if (totalHours > 0) {
        return `${paddedHours}:${paddedMinutes}:${paddedSeconds}`;
    }
    else {
        return `${paddedMinutes}:${paddedSeconds}`;
    }
}

/** 1536 -> "1.5 KB", 4_500_000_000 -> "4.19 GB" */
export function formatBytes(bytes: number): string {
    const units = ["B", "KB", "MB", "GB", "TB"]
    let value = bytes
    let unit = 0
    while (value >= 1024 && unit < units.length - 1) {
        value /= 1024
        unit++
    }
    // whole bytes need no decimals; gigabytes are where the second decimal starts to matter
    const decimals = unit === 0 ? 0 : unit >= 3 ? 2 : 1
    return `${value.toFixed(decimals)} ${units[unit]}`
}
