import { gridColumns, tileHeight, tileWidth } from './gridLayout';
import { participantInitial } from './participantInitial';

describe('gridColumns', () => {
  it.each([
    [1, 1],
    [2, 1],
    [3, 2],
    [4, 2],
    [8, 2],
  ] as const)('gives %i tile(s) %i column(s)', (tiles, columns) => {
    expect(gridColumns(tiles)).toBe(columns);
  });

  it('does not break with nobody', () => {
    expect(gridColumns(0)).toBe(1);
  });
});

describe('tileWidth', () => {
  it('gives a tile alone the screen minus its padding', () => {
    expect(tileWidth(400, 1)).toBe(368);
  });

  it('gives each of two tiles the whole width too: they go one under the other', () => {
    expect(tileWidth(400, 2)).toBe(368);
  });

  it('splits two columns and the gap between them from three tiles', () => {
    expect(tileWidth(400, 3)).toBe(180);
  });

  it('rounds down, so the row never overflows', () => {
    expect(tileWidth(401, 3)).toBe(180);
  });
});

describe('tileHeight', () => {
  it.each([1, 2] as const)('is horizontal with %i tile(s): width * 3/4 (C9)', (count) => {
    expect(tileHeight(368, count)).toBe(276);
    expect(tileHeight(180, count)).toBe(135);
  });

  it.each([3, 8] as const)('is 3:4, vertical, with %i tiles (C9)', (count) => {
    expect(tileHeight(180, count)).toBe(240);
    expect(tileHeight(368, count)).toBe(491);
  });

  it('rounds to a whole number', () => {
    expect(tileHeight(185, 3)).toBe(247);
    expect(tileHeight(185, 1)).toBe(139);
  });
});

describe('participantInitial', () => {
  it.each([
    ['Ana', 'A'],
    ['  beto', 'B'],
    ['', '?'],
    ['   ', '?'],
  ] as const)('gives the letter for %p: %p', (name, letter) => {
    expect(participantInitial(name)).toBe(letter);
  });
});
