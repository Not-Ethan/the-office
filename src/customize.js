// Avatar customization: defaults, validation, and palette application. Pure (no DOM).

export const CUSTOM_DEFAULTS = { shirt: '#3f73b3', hair: '#7a4a22', name: 'you' };

export function sanitizeCustom(c) {
  const o = c && typeof c === 'object' ? c : {};
  const hex = (v, d) => (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v : d);
  const name = (typeof o.name === 'string' ? o.name.slice(0, 16) : '') || CUSTOM_DEFAULTS.name;
  return { shirt: hex(o.shirt, CUSTOM_DEFAULTS.shirt), hair: hex(o.hair, CUSTOM_DEFAULTS.hair), name };
}

export function playerPalette(base, custom) {
  const c = sanitizeCustom(custom);
  return { ...base, S: c.shirt, h: c.hair };
}
