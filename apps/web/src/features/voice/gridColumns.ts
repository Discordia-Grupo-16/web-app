// A tile never gets narrower than this: when they do not all fit, the panel scrolls.
export const MIN_TILE_WIDTH = 240;
// The gap between tiles, in px (the `gap-2` of the grid).
export const TILE_GAP = 8;

const TILE_ASPECT = 16 / 9;

export interface GridLayout {
    columns: number;
    /** In whole px; the height of the tile is 9/16 of it. */
    tileWidth: number;
}

// Between the best tile and a smaller one, more columns win while the tile loses less than this.
const COLUMNS_TOLERANCE = 0.85;

// The columns that make the tiles biggest in a panel of `width` x `height` (C9): for every number of
// columns, the tile is as wide as the width allows or, if the rows do not fit in the height, as wide
// as the height allows at 16:9. The widest tile sets the bar; among the numbers of columns that reach 85% of
// it (and never go under the minimum), the one with more columns wins, so two people sit side by side.
export const bestGridLayout = (count: number, width: number, height: number, gap: number): GridLayout => {
    // 240 px, or the whole panel if it is narrower than that: a tile never sticks out of it.
    const minWidth = Math.max(0, Math.min(MIN_TILE_WIDTH, Math.floor(width)));
    if (count <= 0) return { columns: 1, tileWidth: minWidth };

    const tiles: number[] = [];
    for (let c = 1; c <= count; c++) {
        const rows = Math.ceil(count / c);
        const byWidth = (width - gap * (c - 1)) / c;
        const byHeight = ((height - gap * (rows - 1)) / rows) * TILE_ASPECT;
        tiles.push(Math.min(byWidth, byHeight));
    }
    const widest = Math.max(...tiles);

    if (widest >= minWidth) {
        const bar = Math.max(widest * COLUMNS_TOLERANCE, minWidth);
        const columns = tiles.findLastIndex((tile) => tile >= bar) + 1;
        return { columns, tileWidth: Math.floor(tiles[columns - 1]) };
    }

    // They do not all fit at the minimum: as many columns as fit at 240 px, using the whole width, and the
    // panel scrolls.
    const fitting = Math.min(count, Math.max(1, Math.floor((width + gap) / (minWidth + gap))));
    return { columns: fitting, tileWidth: Math.max(minWidth, Math.floor((width - gap * (fitting - 1)) / fitting)) };
};
