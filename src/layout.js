// Dynamic office geometry: the world grows with the number of active cubicles.
export const TILE = 12;

const MIN_CUBES = 4;            // floor never smaller than a 2x2 cubicle area
const CELL = 5 * TILE;          // cubicle cell pitch (4*TILE slot + 1*TILE gap)
const SLOT = 4 * TILE;          // cubicle interior size
const OFFICE = { x: 1 * TILE, y: 1 * TILE, w: 7 * TILE, h: 6 * TILE };
const GRID_X0 = 10 * TILE;      // cubicle grid starts right of the office (hallway gap)
const GRID_Y0 = 1 * TILE;

export function layout(n) {
  const eff = Math.max(n, MIN_CUBES);
  const cols = Math.ceil(Math.sqrt(eff));
  const rows = Math.ceil(eff / cols);
  const worldW = Math.max(GRID_X0 + cols * CELL, OFFICE.x + OFFICE.w) + TILE;
  const worldH = Math.max(GRID_Y0 + rows * CELL, OFFICE.y + OFFICE.h + 6 * TILE) + TILE;
  return {
    tile: TILE, cols, rows, worldW, worldH,
    claudeOffice: { ...OFFICE },
    claudeAnchor: { x: OFFICE.x + OFFICE.w / 2, y: OFFICE.y + OFFICE.h / 2 },
    spawn: { x: OFFICE.x + OFFICE.w / 2, y: OFFICE.y + OFFICE.h + 3 * TILE },
    doorPoint: { x: OFFICE.x + OFFICE.w / 2, y: OFFICE.y + OFFICE.h },
    cubicleSlot: (i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      return { x: GRID_X0 + col * CELL + CELL / 2, y: GRID_Y0 + row * CELL + CELL / 2, w: SLOT, h: SLOT };
    },
  };
}
