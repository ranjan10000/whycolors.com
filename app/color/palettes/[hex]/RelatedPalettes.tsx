// app/color/palettes/[hex]/RelatedPalettes.tsx
// Server component: renders plain <a> links, so crawlers can follow them.
import Link from 'next/link';
import chroma from 'chroma-js';
import { getColorName } from '@/lib/color-utils';
import { getHarmonyColors, getNearestColors } from  '@/components/color/related-colors';

interface RelatedPalettesProps {
  /** clean hex without "#", lowercase */
  hex: string;
  colorName: string;
  /** Optional, e.g. `/color/shades/${hex}`. Link is skipped when omitted. */
  shadesHref?: string;
  /** How many "similar colors" to show (default 8) */
  similarCount?: number;
}

/* ---------------- UI ---------------- */

function ColorCard({ hex, caption }: { hex: string; caption?: string }) {
  const name = getColorName(`#${hex}`) || `#${hex.toUpperCase()}`;
  const ink =
    chroma.contrast(`#${hex}`, '#ffffff') >= chroma.contrast(`#${hex}`, '#111827')
      ? '#ffffff'
      : '#111827';

  return (
    <li>
      <Link
        href={`/color/palettes/${hex}`}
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
            {name} color palettes
          </span>
        </span>
      </Link>
    </li>
  );
}

export default function RelatedPalettes({
  hex,
  colorName,
  shadesHref,
  similarCount = 8,
}: RelatedPalettesProps) {
  const used = new Set<string>([hex]);

  const harmonies = getHarmonyColors(hex, used);

  const similar = getNearestColors(hex, used, similarCount);

  if (harmonies.length === 0 && similar.length === 0) return null;

  return (
    <section aria-labelledby="related-palettes-title" className="mt-12">
      <h2
        id="related-palettes-title"
        className="text-xl sm:text-2xl font-bold tracking-tight text-gray-900 dark:text-white"
      >
        Related color palettes
      </h2>

      <nav
        aria-label={`Explore ${colorName}`}
        className="mt-3 flex flex-wrap gap-2 text-sm"
      >
        <Link
          href={`/color/${hex}`}
          className="rounded-full border border-gray-200 bg-white px-3.5 py-1.5 font-medium text-gray-700 hover:bg-gray-100 dark:border-white/10 dark:bg-white/5 dark:text-gray-200 dark:hover:bg-white/10"
        >
          {colorName} color details
        </Link>
        {shadesHref && (
          <Link
            href={shadesHref}
            className="rounded-full border border-gray-200 bg-white px-3.5 py-1.5 font-medium text-gray-700 hover:bg-gray-100 dark:border-white/10 dark:bg-white/5 dark:text-gray-200 dark:hover:bg-white/10"
          >
            {colorName} shades
          </Link>
        )}
      </nav>

      {harmonies.length > 0 && (
        <div className="mt-6">
          <h3 className="text-base font-semibold text-gray-800 dark:text-gray-200">
            Color harmonies of {colorName}
          </h3>
          <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {harmonies.flatMap(({ label, items }) =>
              items.map((h) => <ColorCard key={`${label}-${h}`} hex={h} caption={label} />)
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
              <ColorCard key={h} hex={h} />
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}