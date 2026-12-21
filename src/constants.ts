export const TOP_BAR_HEIGHT = 32
export const BOTTOM_BAR_HEIGHT = 32
export const TABLE_CELL_HEIGHT = 56
export const TABLE_HEADER_HEIGHT = 40
export const CELL_HEIGHT = 220
/** the height of a poster in the grid, by the size chosen in the settings */
export const POSTER_HEIGHT = { small: 160, medium: CELL_HEIGHT, large: 300 } as const
export const posterWidth = (height: number) => height * 15 / 10
export const TMDB_IMG_PATH = "https://image.tmdb.org/t/p/"