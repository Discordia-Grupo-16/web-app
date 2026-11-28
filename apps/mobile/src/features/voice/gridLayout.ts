// Horizontal padding of the call screen, on both sides, and the gap between tiles.
const SCREEN_PADDING = 32;
const TILE_GAP = 8;

// A phone is narrow: with one or two people each tile takes the whole row; from three, they go in pairs.
export const gridColumns = (count: number) => (count <= 2 ? 1 : 2);

export const tileWidth = (screenWidth: number, count: number) => {
  const columns = gridColumns(count);
  return Math.floor((screenWidth - SCREEN_PADDING - TILE_GAP * (columns - 1)) / columns);
};

// Horizontal (height = width * 3/4) with one or two people, vertical 3:4 (height = width * 4/3) from three (C9).
// Explicit because the children of a tile are absolute: with an aspect ratio alone,
// a flex-wrap row stretches the tile to the height of the row, which is 0.
export const tileHeight = (width: number, count: number) =>
  Math.round(count <= 2 ? (width * 3) / 4 : (width * 4) / 3);
