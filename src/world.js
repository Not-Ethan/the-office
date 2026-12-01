// Theme palettes for the office. Floor/room layout lives in layout.js.

export const THEMES = {
  day:    { name: 'Daylight',    floorA: '#caa978', floorB: '#bd9d6c', border: '#4a2f18', office: '#9c6b3f', officeEdge: '#4a2f18', cube: '#7fa86b', cubeEdge: '#3c5230', text: '#2f2012', panelBg: '#fff3df' },
  night:  { name: 'After Hours', floorA: '#2a2f3d', floorB: '#252a38', border: '#11131c', office: '#383351', officeEdge: '#15121f', cube: '#2c3838', cubeEdge: '#15201f', text: '#e8dcc0', panelBg: '#241f30' },
  forest: { name: 'Forest',      floorA: '#6f8f57', floorB: '#647f4e', border: '#34421f', office: '#8a5a34', officeEdge: '#3a2410', cube: '#5a8f4a', cubeEdge: '#2f4a26', text: '#23311a', panelBg: '#fff1d8' },
  synth:  { name: 'Synthwave',   floorA: '#241142', floorB: '#1b0d33', border: '#ff5fc8', office: '#3a1a5a', officeEdge: '#ff5fc8', cube: '#16324f', cubeEdge: '#33e0ff', text: '#ffd9f3', panelBg: '#1a0f2e' },
};
export const DEFAULT_THEME = 'day';
