import { describe, expect, it } from 'vitest';
import { bestGridLayout, MIN_TILE_WIDTH } from './gridColumns';

const GAP = 8;

describe('bestGridLayout (C9)', () => {
    describe('in a big panel (1200 x 700)', () => {
        it.each([
            // participants, columns, tile width in px
            [1, 1, 1200],
            // Stacked they would be 615 wide, side by side 596: that loses less than 15%, so side by side.
            [2, 2, 596],
            [3, 2, 596],
            [4, 2, 596],
            // Three columns (394) are within 15% of the best, two columns of three rows (405).
            [6, 3, 394],
            [8, 3, 394],
        ] as const)('lays %i participant(s) out in %i column(s) of %i px', (count, columns, tileWidth) => {
            expect(bestGridLayout(count, 1200, 700, GAP)).toEqual({ columns, tileWidth });
        });
    });

    describe('between more columns and a bigger tile', () => {
        it.each([
            [1200, 700],
            [1370, 850],
        ] as const)('puts two participants side by side in a panel of %i x %i', (width, height) => {
            expect(bestGridLayout(2, width, height, GAP).columns).toBe(2);
        });

        it('gives 681 px to each of two participants in 1370 x 850', () => {
            expect(bestGridLayout(2, 1370, 850, GAP)).toEqual({ columns: 2, tileWidth: 681 });
        });

        it('keeps the fewer columns when the bigger tile is better by more than 15%', () => {
            // Stacked: 704 wide. Side by side: 496, 70% of it.
            expect(bestGridLayout(2, 1000, 800, GAP)).toEqual({ columns: 1, tileWidth: 704 });
        });

        it('never picks more columns if their tile goes under the minimum', () => {
            // Side by side they would be 230, 92% of the stacked 249, but under 240.
            expect(bestGridLayout(2, 468, 289, GAP)).toEqual({ columns: 1, tileWidth: 249 });
        });
    });

    describe('in a small panel (500 x 300)', () => {
        it.each([
            [1, 1, 500],
            // Stacked they would be 259, side by side 246 (95%): side by side.
            [2, 2, 246],
            [3, 2, 246],
            [4, 2, 246],
            // From here the best tile is under the minimum: the columns that fit at 240, and the panel scrolls.
            [6, 2, 246],
            [8, 2, 246],
        ] as const)('lays %i participant(s) out in %i column(s) of %i px', (count, columns, tileWidth) => {
            expect(bestGridLayout(count, 500, 300, GAP)).toEqual({ columns, tileWidth });
        });
    });

    describe('the minimum width of a tile', () => {
        it.each([
            [1200, 700],
            [500, 300],
            [1000, 200],
            [400, 800],
        ] as const)('is respected in a panel of %i x %i, for any number of participants', (width, height) => {
            for (const count of [1, 2, 3, 4, 6, 8, 12]) {
                expect(bestGridLayout(count, width, height, GAP).tileWidth).toBeGreaterThanOrEqual(MIN_TILE_WIDTH);
            }
        });

        it('uses the columns that fit at the minimum, spread over the whole width', () => {
            // 4 x 240 + 3 gaps = 984 fit in 1000: four columns of (1000 - 24) / 4 = 244.
            expect(bestGridLayout(8, 1000, 200, GAP)).toEqual({ columns: 4, tileWidth: 244 });
        });

        it('falls to one column when only one tile fits', () => {
            expect(bestGridLayout(8, 400, 300, GAP)).toEqual({ columns: 1, tileWidth: 400 });
        });

        it('is the width of the panel when the panel is narrower than a tile, so it does not stick out', () => {
            expect(bestGridLayout(8, 200, 300, GAP)).toEqual({ columns: 1, tileWidth: 200 });
            expect(bestGridLayout(1, 200, 800, GAP)).toEqual({ columns: 1, tileWidth: 200 });
            for (const count of [2, 3, 6]) {
                expect(bestGridLayout(count, 200, 800, GAP).tileWidth).toBeLessThanOrEqual(200);
            }
        });

        it('never uses more columns than participants', () => {
            expect(bestGridLayout(2, 3000, 100, GAP).columns).toBeLessThanOrEqual(2);
        });
    });

    it('does not break with nobody, nor with a panel that is not measured yet', () => {
        expect(bestGridLayout(0, 1200, 700, GAP)).toEqual({ columns: 1, tileWidth: MIN_TILE_WIDTH });
        expect(bestGridLayout(3, 0, 0, GAP)).toEqual({ columns: 1, tileWidth: 0 });
    });
});
