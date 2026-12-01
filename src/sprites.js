// Pixel-grid sprites (from the approved Pixel Cozy mockups) + pure expansion.
// '.' and ' ' are transparent. Other chars are palette keys.

export const HUMAN = [
  '...oooo...',
  '..ohhhho..',
  '.ohhhhhho.',
  '.ohkkkkho.',
  '.okkkkkko.',
  '.okekkeko.',
  '.okkkkkko.',
  '.oSSSSSSo.',
  '.oSSSSSSo.',
  '.oPPPPPPo.',
  '.oPPPPPPo.',
  '.oPP..PPo.',
  '.obb..bbo.',
];

export const HUMAN_PALETTE = {
  o: '#2a1c10', h: '#7a4a22', k: '#f1c79b', e: '#20140a',
  S: '#3f73b3', P: '#36404b', b: '#241a10',
};

// The little Claude Code guy. 'C' = body color, 'e' = eyes.
export const GUY = [
  '.CCCCCCCCCC.',
  'CCCCCCCCCCCC',
  'CCeeCCCCeeCC',
  'CCeeCCCCeeCC',
  'CCCCCCCCCCCC',
  'CCCCCCCCCCCC',
  'CCCCCCCCCCCC',
  '.CCCCCCCCCC.',
  '..C.C..C.C..',
  '..C.C..C.C..',
];

export function guyPalette(color) {
  return { C: color, e: '#191919' };
}

export function gridSize(grid) {
  return { w: grid[0].length, h: grid.length };
}

export function expandGrid(grid, palette) {
  const out = [];
  for (let y = 0; y < grid.length; y++) {
    const row = grid[y];
    for (let x = 0; x < row.length; x++) {
      const color = palette[row[x]];
      if (color) out.push({ x, y, color });
    }
  }
  return out;
}

// Second walk frame: legs in a stepped position. Animated against the base frame while moving.
export const HUMAN_WALK = [
  '...oooo...',
  '..ohhhho..',
  '.ohhhhhho.',
  '.ohkkkkho.',
  '.okkkkkko.',
  '.okekkeko.',
  '.okkkkkko.',
  '.oSSSSSSo.',
  '.oSSSSSSo.',
  '.oPPPPPPo.',
  '.oPPPPPPo.',
  '.o.PPPP.o.',
  '.o.bbbb.o.',
];

export const GUY_WALK = [
  '.CCCCCCCCCC.',
  'CCCCCCCCCCCC',
  'CCeeCCCCeeCC',
  'CCeeCCCCeeCC',
  'CCCCCCCCCCCC',
  'CCCCCCCCCCCC',
  'CCCCCCCCCCCC',
  '.CCCCCCCCCC.',
  '...CC..CC...',
  '...CC..CC...',
];
