// components/color/RelatedColors.tsx
// Server component: plain <a> links, crawlable. Render it from the color page.tsx
// (server component), right after the client component.
import Link from 'next/link';
import chroma from 'chroma-js';
import { getColorName } from '@/lib/color-utils';
import { getHarmonyColors, getNearestColors } from '@/components/color/related-colors';

interface RelatedColorsProps {
  /** clean hex without "#", lowercase */
  hex: string;
  colorName: string;
  /** Route prefixes, change these if your URLs differ */
  colorPath?: string; // -> /color/[hex]
  palettesPath?: string; // -> /color/palettes/[hex]
  shadesPath?: string; // -> /color/shades/[hex]
  /** How many "similar colors" to show (default 8) */
  similarCount?: number;
}

const pill =
  'rounded-full border border-gray-200 bg-white px-3.5 py-1.5 font-medium text-gray-700 hover:bg-gray-100 dark:border-white/10 dark:bg-white/5 dark:text-gray-200 dark:hover:bg-white/10';

function ColorCard({
  hex,
  href,
  caption,
}: {
  hex: string;
  href: string;
  caption?: string;
}) {
  const name = getColorName(`#${hex}`) || `#${hex.toUpperCase()}`;
  const ink =
    chroma.contrast(`#${hex}`, '#ffffff') >= chroma.contrast(`#${hex}`, '#111827')
      ? '#ffffff'
      : '#111827';

  return (
    <li>
      <Link
        href={href}
        className="group block overflow-hidden rounded-2xl border border-gray-200 bg-white transition hover:-translate-y-0.5 hover:shadow-lg dark:border-white/10 dark:bg-white/5"
      >
        <span
          className="flex h-20 items-end p-3 font-mono text-xs font-semibold"
          style={{ backgroundColor: `#${hex}`, color: ink }}
        >
          #{hex.toUpperCase()}
        </span>
        <span className="block p-3">
          {caption && (
            <span className="mb-0.5 block text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
              {caption}
            </span>
          )}
          <span className="block text-sm font-semibold text-gray-900 group-hover:text-[#7c3aed] dark:text-white">
            {name}
          </span>
        </span>
      </Link>
    </li>
  );
}

export default function RelatedColors({
  hex,
  colorName,
  colorPath = '/color',
  palettesPath = '/color/palettes',
  shadesPath = '/color/shades',
  similarCount = 8,
}: RelatedColorsProps) {
  const used = new Set<string>([hex]);
  const harmonies = getHarmonyColors(hex, used);
  const similar = getNearestColors(hex, used, similarCount);

  if (harmonies.length === 0 && similar.length === 0) return null;

  return (
    <section
      aria-labelledby="related-colors-title"
      className="max-w-7xl mx-auto mt-12 px-4 sm:px-6 md:px-8 pb-16"
    >
      <h2
        id="related-colors-title"
        className="text-xl sm:text-2xl font-bold tracking-tight text-gray-900 dark:text-white"
      >
        Related colors
      </h2>

      <nav
        aria-label={`Explore ${colorName}`}
        className="mt-3 flex flex-wrap gap-2 text-sm"
      >
        <Link href={`${palettesPath}/${hex}`} className={pill}>
          {colorName} color palettes
        </Link>
        <Link href={`${shadesPath}/${hex}`} className={pill}>
          {colorName} shades
        </Link>
      </nav>

      {harmonies.length > 0 && (
        <div className="mt-6">
          <h3 className="text-base font-semibold text-gray-800 dark:text-gray-200">
            Colors that pair with {colorName}
          </h3>
          <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {harmonies.flatMap(({ label, items }) =>
              items.map((h) => (
                <ColorCard
                  key={`${label}-${h}`}
                  hex={h}
                  href={`${colorPath}/${h}`}
                  caption={label}
                />
              ))
            )}
          </ul>
        </div>
      )}

      {similar.length > 0 && (
        <div className="mt-8">
          <h3 className="text-base font-semibold text-gray-800 dark:text-gray-200">
            Colors similar to {colorName}
          </h3>
          <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {similar.map((h) => (
              <ColorCard key={h} hex={h} href={`${colorPath}/${h}`} />
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}