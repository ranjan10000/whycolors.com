// components/shades/RelatedShades.tsx
// Server component: plain <a> links, crawlable. Render it from the shades page.tsx
// (server component), right after <ShadesClient />.
import Link from 'next/link';
import { getColorName } from '@/lib/color-utils';
import { generateShades } from '@/lib/dynamic-palettes';
import { getHarmonyColors, getNearestColors } from '@/components/color/related-colors';

interface RelatedShadesProps {
  /** clean hex without "#", lowercase */
  hex: string;
  colorName: string;
  /** Route prefixes, change these if your URLs differ */
  shadesPath?: string; // -> /shades/[hex]
  palettesPath?: string; // -> /color/palettes/[hex]
  detailsPath?: string; // -> /color/[hex]
  /** How many "similar colors" to show (default 8) */
  similarCount?: number;
}

const pill =
  'rounded-full border border-gray-200 bg-white px-3.5 py-1.5 font-medium text-gray-700 hover:bg-gray-100 dark:border-white/10 dark:bg-white/5 dark:text-gray-200 dark:hover:bg-white/10';

/* ---------------- UI ---------------- */

function ShadeCard({
  hex,
  href,
  caption,
}: {
  hex: string;
  href: string;
  caption?: string;
}) {
  const name = getColorName(`#${hex}`) || `#${hex.toUpperCase()}`;
  // Dark → base → light ladder, so the card previews what the page contains
  const ladder = generateShades(`#${hex}`, 5);

  return (
    <li>
      <Link
        href={href}
        className="group block overflow-hidden rounded-2xl border border-gray-200 bg-white transition hover:-translate-y-0.5 hover:shadow-lg dark:border-white/10 dark:bg-white/5"
      >
        <span className="flex h-16" aria-hidden="true">
          {ladder.map((c) => (
            <span key={c} className="flex-1" style={{ backgroundColor: c }} />
          ))}
        </span>
        <span className="block p-3">
          {caption && (
            <span className="mb-0.5 block text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
              {caption}
            </span>
          )}
          <span className="block text-sm font-semibold text-gray-900 group-hover:text-[#7c3aed] dark:text-white">
            {name} shades
          </span>
          <span className="block font-mono text-xs text-gray-500 dark:text-gray-400">
            #{hex.toUpperCase()}
          </span>
        </span>
      </Link>
    </li>
  );
}

export default function RelatedShades({
  hex,
  colorName,
  shadesPath = '/shades',
  palettesPath = '/color/palettes',
  detailsPath = '/color',
  similarCount = 8,
}: RelatedShadesProps) {
  const used = new Set<string>([hex]);

  const harmonies = getHarmonyColors(hex, used);

  const similar = getNearestColors(hex, used, similarCount);

  if (harmonies.length === 0 && similar.length === 0) return null;

  return (
    <section
      aria-labelledby="related-shades-title"
      className="max-w-7xl mx-auto mt-12 px-4 sm:px-6 md:px-8 pb-16"
    >
      <h2
        id="related-shades-title"
        className="text-xl sm:text-2xl font-bold tracking-tight text-gray-900 dark:text-white"
      >
        Related color shades
      </h2>

      <nav
        aria-label={`Explore ${colorName}`}
        className="mt-3 flex flex-wrap gap-2 text-sm"
      >
        <Link href={`${detailsPath}/${hex}`} className={pill}>
          {colorName} color details
        </Link>
        <Link href={`${palettesPath}/${hex}`} className={pill}>
          {colorName} color palettes
        </Link>
      </nav>

      {harmonies.length > 0 && (
        <div className="mt-6">
          <h3 className="text-base font-semibold text-gray-800 dark:text-gray-200">
            Shades of colors that pair with {colorName}
          </h3>
          <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {harmonies.flatMap(({ label, items }) =>
              items.map((h) => (
                <ShadeCard
                  key={`${label}-${h}`}
                  hex={h}
                  href={`${shadesPath}/${h}`}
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
            Shades of colors similar to {colorName}
          </h3>
          <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {similar.map((h) => (
              <ShadeCard key={h} hex={h} href={`${shadesPath}/${h}`} />
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}