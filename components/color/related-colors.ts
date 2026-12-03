// lib/related-colors.ts
// Shared helpers for "related colors" link blocks (server-side, no React).
import chroma from 'chroma-js';

type Lab = [number, number, number];
type Entry = { hex: string; lab: Lab };

let catalog: Entry[] | null = null;

// 6 steps per channel = 216 colors, evenly spread over the whole RGB cube.
// (getCachedColors(500) is just the first 500 of an ordered list, so it is all dark
// colors and can't be used as a representative set.)
const STEPS = ['00', '33', '66', '99', 'cc', 'ff'];

/** Evenly spread link targets (hex without "#"), computed once per server instance. */
function getCatalog(): Entry[] {
  if (catalog) return catalog;
  const out: Entry[] = [];
  for (const r of STEPS)
    for (const g of STEPS)
      for (const b of STEPS) {
        const hex = `${r}${g}${b}`;
        out.push({ hex, lab: chroma(`#${hex}`).lab() as Lab });
      }
  catalog = out;
  return out;
}

function labDistance(a: Lab, b: Lab): number {
  return (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
}

/** Closest curated colors to `target` (hex without "#"), skipping `exclude`. */
export function getNearestColors(
  target: string,
  exclude: Set<string>,
  count: number
): string[] {
  const lab = chroma(`#${target}`).lab() as Lab;
  return getCatalog()
    .filter((e) => !exclude.has(e.hex))
    .map((e) => ({ hex: e.hex, d: labDistance(lab, e.lab) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, count)
    .map((e) => e.hex);
}

export function rotateHue(hex: string, degrees: number): string {
  const [h, s, l] = chroma(`#${hex}`).hsl();
  const hue = (((Number.isFinite(h) ? h : 0) + degrees) % 360 + 360) % 360;
  return chroma.hsl(hue, s, l).hex().replace('#', '').toLowerCase();
}

export const HARMONIES = [
  { label: 'Complementary', degrees: [180] },
  { label: 'Analogous', degrees: [-30, 30] },
  { label: 'Triadic', degrees: [120, 240] },
] as const;

/** Harmony partners snapped to curated colors; mutates `used` so nothing repeats. */
export function getHarmonyColors(hex: string, used: Set<string>) {
  return HARMONIES.map(({ label, degrees }) => ({
    label,
    items: degrees.flatMap((deg) => {
      const [pick] = getNearestColors(rotateHue(hex, deg), used, 1);
      if (!pick) return [];
      used.add(pick);
      return [pick];
    }),
  })).filter((g) => g.items.length > 0);
}