// app/color/palettes/[hex]/PaletteClient.tsx
'use client';

import {
  useState,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  memo,
  startTransition,
} from 'react';
import type { ChangeEvent, CSSProperties, KeyboardEvent, ReactNode } from 'react';

import Link from 'next/link';
import { Copy, Check, Pipette, Rows3, Blend, MoreHorizontal, X } from 'lucide-react';

import {
  generateAllPalettes,
  normalizeHex,
  getColorNameFromHex,
} from '@/lib/dynamic-palettes';
import DynamicSocialShare from '@/app/DynamicSocialShare';
import SocialShare from '@/components/color/SocialShare';
import { isValidHex } from '@/lib/color-utils';
import RelatedPalettes from './RelatedPalettes';

interface PaletteType {
  id: string;
  label: string;
  colors: string[];
}

interface PaletteClientProps {
  hex: string;
  fullHex: string;
  colorName: string;
  paletteTypes: PaletteType[];
}

type ViewMode = 'swatches' | 'gradient';
type HistoryMode = 'push' | 'replace' | 'none';

const COPY_TIMEOUT = 2000;
const COLOR_PICKER_ID = 'palette-color-picker';
const DEBOUNCE_DELAY = 300;
const PICKER_PALETTE_DELAY = 120;

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

// ✅ Color name cache — getColorNameFromHex oru color-kku oru thadava mattum
const nameCache = new Map<string, string>();
function cachedColorName(hex: string): string {
  const key = hex.toLowerCase();
  let name = nameCache.get(key);
  if (name === undefined) {
    name = getColorNameFromHex(hex);
    if (nameCache.size > 2000) {
      const firstKey = nameCache.keys().next().value;
      if (firstKey) nameCache.delete(firstKey);
    }
    nameCache.set(key, name);
  }
  return name;
}

function hexToRgb(hexValue: string): [number, number, number] | null {
  const clean = hexValue.replace('#', '').trim();
  if (clean.length < 6) return null;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return null;
  return [r, g, b];
}

function getTextColor(hexValue: string): string {
  const rgb = hexToRgb(hexValue);
  if (!rgb) return '#17191D';
  const [r, g, b] = rgb;
  return r * 0.299 + g * 0.587 + b * 0.114 > 170 ? '#17191D' : '#FFFFFF';
}

function expandShortHex(value: string): string {
  const clean = value.replace('#', '').trim();
  if (clean.length !== 3) return clean;
  return clean.split('').map((char) => char + char).join('');
}

function normalizeInputHex(value: string): string | null {
  const cleanHex = value.replace('#', '').replace(/[^a-fA-F0-9]/g, '').trim();
  if (cleanHex.length !== 3 && cleanHex.length !== 6) return null;
  if (!isValidHex(cleanHex)) return null;
  return expandShortHex(cleanHex).toLowerCase();
}

async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* fall through */ }
  try {
    const textArea = document.createElement('textarea');
    textArea.value = text;
    textArea.style.position = 'fixed';
    textArea.style.opacity = '0';
    textArea.setAttribute('readonly', '');
    document.body.appendChild(textArea);
    textArea.focus();
    textArea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textArea);
    return ok;
  } catch (error) {
    console.error('Failed to copy:', error);
    return false;
  }
}

function relativeLuminance(hexValue: string): number {
  const rgb = hexToRgb(hexValue);
  if (!rgb) return 0;
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(foreground: string, background: string): number {
  const l1 = relativeLuminance(foreground);
  const l2 = relativeLuminance(background);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function contrastGrade(ratio: number): string {
  if (ratio >= 7) return 'AAA';
  if (ratio >= 4.5) return 'AA';
  if (ratio >= 3) return 'AA large';
  return 'Fails';
}

function ContrastChips({ color }: { color: string }) {
  const items = [
    { label: 'White text', fg: '#FFFFFF', border: 'rgba(255,255,255,0.55)' },
    { label: 'Black text', fg: '#000000', border: 'rgba(0,0,0,0.45)' },
  ];
  return (
    <ul className="flex flex-wrap gap-2">
      {items.map(({ label, fg, border }) => {
        const ratio = contrastRatio(fg, color);
        return (
          <li
            key={label}
            className="rounded-full px-3 py-1 text-xs font-semibold"
            style={{ backgroundColor: color, color: fg, border: `1px solid ${border}` }}
          >
            {label} {ratio.toFixed(1)}:1 · {contrastGrade(ratio)}
          </li>
        );
      })}
    </ul>
  );
}

function hexToHsl(hexValue: string): string | null {
  const rgb = hexToRgb(hexValue);
  if (!rgb) return null;
  const [r, g, b] = rgb.map((v) => v / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  let h = 0;
  let sat = 0;
  if (d !== 0) {
    sat = d / (1 - Math.abs(2 * l - 1));
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h = Math.round(h * 60);
    if (h < 0) h += 360;
  }
  return `hsl(${h}, ${Math.round(sat * 100)}%, ${Math.round(l * 100)}%)`;
}

/* ------------------------------------------------------------------ */
/* PaletteSkeleton — loading placeholder (ippo color change pannum     */
/* pothu mattum use aagum, initial render-la illa)                     */
/* (✅ theme colors come from Tailwind "dark:" classes, not JS)        */
/* ------------------------------------------------------------------ */

function PaletteSkeleton({ viewMode }: { viewMode: ViewMode }) {
  const bar = 'bg-gray-200 dark:bg-white/10';
  return (
    <div className="animate-pulse" aria-hidden="true">
      {/* Header — real card header-oda same height */}
      <div className="flex items-center justify-between gap-3 pb-3 mb-4 border-b border-gray-200 dark:border-white/10">
        <div>
          <div className="flex h-7 items-center">
            <div className={`h-5 w-32 rounded ${bar}`} />
          </div>
          <div className="flex h-5 items-center">
            <div className={`h-4 w-24 rounded ${bar}`} />
          </div>
        </div>
        <div className={`h-7 w-20 shrink-0 rounded-full ${bar}`} />
      </div>
      {viewMode === 'swatches' ? (
        <div className="flex flex-col sm:flex-row sm:h-32 overflow-hidden rounded-2xl">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className={`h-20 sm:h-auto flex-1 ${bar}`} />
          ))}
        </div>
      ) : (
        <div className={`h-28 sm:h-32 rounded-2xl ${bar}`} />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* LazyPaletteSection — content ALWAYS server-rendered (crawlable).    */
/* Offscreen rendering cost-ah browser-ye skip pannum                  */
/* (content-visibility:auto). No state, no observer, no hydration risk.*/
/* contain-intrinsic-size: mobile-la card romba uyaram (6 x 80px +     */
/* header), desktop-la swatch row 128px + header.                      */
/* ------------------------------------------------------------------ */

function LazyPaletteSection({
  id,
  label,
  children,
}: {
  id: string;
  label: string;
  children: ReactNode;
}) {
  return (
    <section
      id={`palette-${id}`}
      aria-label={`${label} palette`}
      className="min-w-0 scroll-mt-20 [content-visibility:auto] [contain-intrinsic-size:auto_580px] sm:[contain-intrinsic-size:auto_230px]"
    >
      {children}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* PaletteBody — memoized swatches / gradient                          */
/* ------------------------------------------------------------------ */

interface PaletteBodyProps {
  typeId: string;
  colors: string[];
  viewMode: ViewMode;
  baseColor: string;
  copiedColor: string | null;
  textColorMap: Map<string, string>;
  onCopy: (color: string) => void;
  onDetail: (color: string) => void;
}

const PaletteBody = memo(function PaletteBody({
  typeId,
  colors,
  viewMode,
  baseColor,
  copiedColor,
  textColorMap,
  onCopy,
  onDetail,
}: PaletteBodyProps) {
  const baseLower = baseColor.toLowerCase();

  // Touch devices (can't hover): tap opens the details modal.
  // Hover-capable devices: click copies, code/details show on hover.
  const handlePress = (color: string) => {
    const touchOnly =
      typeof window !== 'undefined' && window.matchMedia('(hover: none)').matches;
    if (touchOnly) onDetail(color);
    else onCopy(color);
  };

  if (viewMode === 'swatches') {
    return (
      <div className="flex flex-col sm:flex-row sm:h-32 overflow-hidden rounded-2xl">
        {colors.map((color, i) => {
          const isCopied = copiedColor === color;
          const isBase = color.toLowerCase() === baseLower;
          const textColor = textColorMap.get(color.toLowerCase()) ?? '#17191D';
          const rgb = hexToRgb(color);
          const name = cachedColorName(color);
          return (
            <div
              key={`${typeId}-${color}-${i}`}
              className="group relative h-20 sm:h-auto sm:flex-1 sm:hover:flex-[2.2] transition-[flex] duration-300 ease-out motion-reduce:transition-none min-w-0"
              style={{ backgroundColor: color, color: textColor }}
            >
              <button
                type="button"
                onClick={() => handlePress(color)}
                aria-label={`Copy ${color}`}
                className="absolute inset-0 w-full h-full"
                style={{ outlineColor: textColor }}
              />
              {isBase && (
                <>
                  {/* Mobile: pill (original) */}
                  <span
                    className="pointer-events-none sm:hidden absolute top-3 left-3 text-xs font-semibold px-2 py-0.5 rounded-full"
                    style={{ border: `1px solid ${textColor}` }}
                  >
                    Base
                  </span>
                  {/* Desktop: small dot */}
                  <span
                    className="pointer-events-none hidden sm:block absolute left-2 top-2 h-2 w-2 rounded-full"
                    style={{ backgroundColor: textColor }}
                    aria-label="Base color"
                  />
                </>
              )}
              {/* Code + details: hover / keyboard focus only (never shown on touch) */}
              <div className="pointer-events-none absolute inset-0 flex items-end justify-between gap-3 p-3 sm:flex-col sm:items-center sm:justify-center sm:gap-1.5 sm:p-1 opacity-0 transition-opacity duration-200 [@media(hover:hover)]:group-hover:opacity-100 group-[:has(:focus-visible)]:opacity-100">
                <span className="min-w-0 sm:max-w-full">
                  <span className="block font-mono text-sm font-bold truncate sm:hidden">
                    {color.toUpperCase()}
                  </span>
                  <span className="hidden sm:block px-1 text-center font-mono text-xs 2xl:text-sm font-bold truncate">
                    {isCopied ? 'Copied' : color.replace('#', '').toUpperCase()}
                  </span>
                  <span className="block text-xs opacity-80 truncate sm:hidden">
                    {name}
                    {rgb ? ` · ${rgb.join(', ')}` : ''}
                  </span>
                </span>
                <span className="shrink-0 flex items-center gap-1">
                  <span
                    className="sm:hidden inline-flex items-center justify-center w-8 h-8 rounded-full"
                    style={{ backgroundColor: `${textColor}22` }}
                    aria-hidden="true"
                  >
                    {isCopied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  </span>
                  <button
                    type="button"
                    onClick={() => onDetail(color)}
                    aria-haspopup="dialog"
                    title={`More details about ${color.toUpperCase()}`}
                    aria-label={`More details about ${color.toUpperCase()}`}
                    className="pointer-events-auto inline-flex items-center justify-center w-8 h-8 sm:w-7 sm:h-7 rounded-full hover:scale-110"
                    style={{ backgroundColor: `${textColor}22`, outlineColor: textColor }}
                  >
                    <MoreHorizontal className="w-4 h-4" aria-hidden="true" />
                  </button>
                </span>
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div className="w-full overflow-x-auto">
      <div
        className="relative h-28 sm:h-32 rounded-2xl overflow-hidden min-w-[var(--mw)] sm:min-w-0"
        style={{
          background: `linear-gradient(to right, ${colors.join(', ')})`,
          '--mw': `${colors.length * 72}px`,
        } as CSSProperties}
      >
        <div
          className="absolute inset-0 grid"
          style={{ gridTemplateColumns: `repeat(${colors.length}, minmax(0, 1fr))` }}
        >
          {colors.map((color, i) => {
            const isBase = color.toLowerCase() === baseLower;
            const isCopied = copiedColor === color;
            const textColor = textColorMap.get(color.toLowerCase()) ?? '#17191D';
            return (
              <div
                key={`${typeId}-${color}-${i}`}
                className="group/color relative"
                style={{ color: textColor }}
              >
                <button
                  type="button"
                  onClick={() => handlePress(color)}
                  aria-label={`${color.toUpperCase()} color`}
                  className="absolute inset-0 w-full h-full"
                  style={{ outlineColor: textColor }}
                />
                <span className="pointer-events-none absolute inset-x-0 bottom-3 text-center text-[11px] sm:text-xs font-mono font-bold opacity-0 group-hover/color:opacity-100 transition-opacity whitespace-nowrap">
                  {isCopied ? 'Copied' : color.toUpperCase()}
                </span>
                {isBase && (
                  <span
                    className="pointer-events-none absolute top-2 left-2 w-2 h-2 rounded-full"
                    style={{ backgroundColor: textColor }}
                    aria-label="Base color"
                  />
                )}
                <button
                  type="button"
                  onClick={() => onDetail(color)}
                  aria-haspopup="dialog"
                  title={`More details about ${color.toUpperCase()}`}
                  aria-label={`More details about ${color.toUpperCase()}`}
                  className="absolute top-1 right-1 inline-flex items-center justify-center w-7 h-7 rounded-full opacity-0 group-hover/color:opacity-100"
                  style={{ backgroundColor: `${textColor}22`, outlineColor: textColor }}
                >
                  <MoreHorizontal className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
});

/* ------------------------------------------------------------------ */
/* Details modal                                                       */
/* ------------------------------------------------------------------ */

interface ColorDetailsModalProps {
  color: string;
  onClose: () => void;
  onUseAsBase: (color: string) => void;
}

function ColorDetailsModal({ color, onClose, onUseAsBase }: ColorDetailsModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const name = cachedColorName(color);
  const rgb = hexToRgb(color);
  const hsl = hexToHsl(color);
  const textColor = getTextColor(color);
  const cleanHex = color.replace('#', '').toLowerCase();

  const rows = [
    { key: 'HEX', value: color.toUpperCase() },
    ...(rgb ? [{ key: 'RGB', value: `rgb(${rgb.join(', ')})` }] : []),
    ...(hsl ? [{ key: 'HSL', value: hsl }] : []),
  ];

  useEffect(() => {
    const trigger = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();

    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') { onClose(); return; }
      if (e.key !== 'Tab' || !dialogRef.current) return;
      const focusable = dialogRef.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled])');
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
      trigger?.focus();
    };
  }, [onClose]);

  const copyValue = async (key: string, value: string) => {
    if (await copyToClipboard(value)) {
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((k) => (k === key ? null : k)), COPY_TIMEOUT);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 sm:p-4"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={`${name} color details`}
        className="flex w-full flex-col overflow-hidden shadow-2xl rounded-t-3xl sm:rounded-3xl sm:max-w-sm max-h-[92vh] max-h-[92dvh] sm:max-h-[90dvh] bg-white text-gray-900 dark:bg-[#14141f] dark:text-white"
      >
        {/* Header — fixed, scroll aagaadhu */}
        <div
          className="relative flex h-28 sm:h-36 shrink-0 items-end p-4 sm:p-5"
          style={{ backgroundColor: color, color: textColor }}
        >
          {/* Mobile bottom-sheet handle */}
          <span
            className="sm:hidden absolute top-2 left-1/2 -translate-x-1/2 h-1 w-10 rounded-full"
            style={{ backgroundColor: `${textColor}55` }}
            aria-hidden="true"
          />
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="absolute top-3 right-3 inline-flex items-center justify-center w-11 h-11 sm:w-9 sm:h-9 rounded-full"
            style={{ backgroundColor: `${textColor}22`, outlineColor: textColor }}
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
          <p className="min-w-0 pr-12 text-xl sm:text-2xl font-bold leading-tight break-words">{name}</p>
        </div>

        {/* Body — chinna screen-la scroll aagum, iOS safe-area padding */}
        <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-2">
          {rows.map(({ key, value }) => (
            <div
              key={key}
              className="flex items-center justify-between gap-3 rounded-xl px-3 sm:px-4 py-2.5 bg-gray-100 dark:bg-white/5"
            >
              <div className="min-w-0">
                <p className="text-xs text-gray-500 dark:text-gray-400">{key}</p>
                <p className="font-mono text-sm font-semibold truncate">{value}</p>
              </div>
              <button
                type="button"
                onClick={() => copyValue(key, value)}
                aria-label={`Copy ${key} value`}
                className={`shrink-0 inline-flex items-center justify-center gap-1.5 rounded-full px-3.5 min-h-10 sm:min-h-0 sm:py-1.5 text-xs font-semibold ${
                  copiedKey === key
                    ? 'bg-emerald-500 text-white'
                    : 'bg-white hover:bg-gray-200 border border-gray-200 dark:bg-white/10 dark:hover:bg-white/20 dark:border-transparent'
                }`}
              >
                {copiedKey === key ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedKey === key ? 'Copied' : 'Copy'}
              </button>
            </div>
          ))}

          <div className="pt-2">
            <p className="text-xs mb-2 text-gray-500 dark:text-gray-400">Text contrast on this color</p>
            <ContrastChips color={color} />
          </div>

          <button
            type="button"
            onClick={() => onUseAsBase(color)}
            className="mt-4 flex w-full min-h-12 items-center justify-center rounded-full text-sm font-semibold px-5 py-3 bg-gray-100 hover:bg-gray-200 text-gray-900 dark:bg-white/10 dark:hover:bg-white/20 dark:text-white"
          >
            Use as base color
          </button>

          <Link
            href={`/color/${cleanHex}`}
            onClick={onClose}
            className="mt-2 flex w-full min-h-12 items-center justify-center rounded-full bg-[#7c3aed] hover:bg-[#6d31d4] text-white text-sm font-semibold px-5 py-3"
          >
            More details
          </Link>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Component                                                           */
/* ------------------------------------------------------------------ */

export default function PaletteClient({
  fullHex,
  colorName,
  paletteTypes: initialPaletteTypes,
}: PaletteClientProps) {
  // ✅ No useTheme / isDark here any more. All theme colors use Tailwind "dark:" classes,
  // so they are right on the very first paint (the layout script adds the "dark" class).

  const [copiedColor, setCopiedColor] = useState<string | null>(null);
  const [copiedAll, setCopiedAll] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>('swatches');
  const [paletteTypes, setPaletteTypes] = useState<PaletteType[]>(initialPaletteTypes);
  const [currentColor, setCurrentColor] = useState<string>(normalizeHex(fullHex));
  const [currentColorName, setCurrentColorName] = useState<string>(colorName);
  const [copyMessage, setCopyMessage] = useState<string | null>(null);
  const [detailColor, setDetailColor] = useState<string | null>(null);
  const closeDetails = useCallback(() => setDetailColor(null), []);
  const [isPaletteLoading, setIsPaletteLoading] = useState(false);
  const [activeSection, setActiveSection] = useState<string | null>(null);
  const [inputValue, setInputValue] = useState<string>(
    `#${normalizeHex(fullHex).replace('#', '').toUpperCase()}`
  );

  const copyColorTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copyAllTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const paletteCache = useRef(new Map<string, PaletteType[]>());
  const currentColorRef = useRef(currentColor);
  const paletteLoadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    currentColorRef.current = currentColor;
  }, [currentColor]);

  /* ---------------- Dynamic breadcrumb + title (H1 ippo component-kulla) ---------------- */
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const breadcrumbDot = document.getElementById('palette-breadcrumb-dot');
    const breadcrumbHex = document.getElementById('palette-breadcrumb-hex');
    if (breadcrumbDot) breadcrumbDot.style.backgroundColor = currentColor;
    if (breadcrumbHex) breadcrumbHex.textContent = currentColor;
    document.title = `${currentColorName} Color Palettes (${currentColor})`;
  }, [currentColorName, currentColor]);

  /* ---------------- Generate palettes (with cache) ---------------- */
  const generatePalettesForColor = useCallback(
    (colorHex: string): PaletteType[] => {
      const cacheKey = colorHex.toLowerCase();
      if (paletteCache.current.has(cacheKey)) {
        return paletteCache.current.get(cacheKey)!;
      }
      try {
        const normalized = normalizeHex(colorHex);
        const paletteEntries = Object.entries(generateAllPalettes(normalized));
        const result = initialPaletteTypes.map((type) => {
          const entry = paletteEntries.find(([key]) => key === type.id);
          return { ...type, colors: entry?.[1] ?? [normalized] };
        });
        if (paletteCache.current.size > 20) {
          const firstKey = paletteCache.current.keys().next().value;
          if (firstKey) paletteCache.current.delete(firstKey);
        }
        paletteCache.current.set(cacheKey, result);
        return result;
      } catch (error) {
        console.error('Error generating palettes:', error);
        return initialPaletteTypes;
      }
    },
    [initialPaletteTypes]
  );

  /* ---------------- Browser URL (DISABLED) ---------------- */
  const updateBrowserUrl = useCallback(
    (_normalizedColor: string, _historyMode: HistoryMode) => {
      return;
    },
    []
  );

  /* ---------------- updatePalette ---------------- */
  const updatePalette = useCallback(
    (newColor: string, historyMode: HistoryMode = 'replace') => {
      if (!newColor) return;
      const cleanInput = newColor.replace('#', '').trim();
      if (!isValidHex(cleanInput)) return;

      try {
        const normalized = normalizeHex(`#${cleanInput}`);
        const display = `#${normalized.replace('#', '').toUpperCase()}`;

        if (normalized.toLowerCase() === currentColorRef.current.toLowerCase()) {
          setInputValue(display);
          updateBrowserUrl(normalized, historyMode);
          return;
        }

        setCurrentColor(normalized);
        setInputValue(display);
        updateBrowserUrl(normalized, historyMode);

        // Heavy work — low priority
        if (paletteLoadTimerRef.current) clearTimeout(paletteLoadTimerRef.current);
        const applyPalettes = () =>
          startTransition(() => {
            setCurrentColorName(cachedColorName(normalized));
            setPaletteTypes(generatePalettesForColor(normalized));
            setIsPaletteLoading(false);
          });

        if (paletteCache.current.has(normalized.toLowerCase())) {
          applyPalettes();
        } else {
          // Show skeleton first, then generate (small delay so it can paint)
          setIsPaletteLoading(true);
          paletteLoadTimerRef.current = setTimeout(applyPalettes, 50);
        }
      } catch (error) {
        console.error('Error updating palette:', error);
      }
    },
    [generatePalettesForColor, updateBrowserUrl]
  );

  /* ---------------- Picker — instant hero, debounced palettes ---------------- */
  const handlePickerChange = useCallback(
    (e: ChangeEvent<HTMLInputElement>) => {
      const cleanHex = e.target.value.replace('#', '');
      if (!cleanHex || !isValidHex(cleanHex)) return;

      const normalized = normalizeHex(`#${cleanHex}`);
      const display = `#${normalized.replace('#', '').toUpperCase()}`;

      // ✅ Instant: hero color + input + H1 name
      setCurrentColor(normalized);
      setCurrentColorName(cachedColorName(normalized));
      setInputValue(display);

      if (paletteLoadTimerRef.current) clearTimeout(paletteLoadTimerRef.current);

      // ✅ Cache hit → palettes udane (low priority)
      const cached = paletteCache.current.get(normalized.toLowerCase());
      if (cached) {
        startTransition(() => {
          setPaletteTypes(cached);
          setIsPaletteLoading(false);
        });
        return;
      }

      // Cache miss → skeleton until palettes are ready
      setIsPaletteLoading(true);

      // ✅ Cache miss → drag nirutha aprom mattum palettes generate
      paletteLoadTimerRef.current = setTimeout(() => {
        startTransition(() => {
          setPaletteTypes(generatePalettesForColor(normalized));
          setIsPaletteLoading(false);
        });
      }, PICKER_PALETTE_DELAY);
    },
    [generatePalettesForColor]
  );

  /* ---------------- Debounced text input ---------------- */
  useEffect(() => {
    const normalizedHex = normalizeInputHex(inputValue);
    if (!normalizedHex) return;
    const normalizedWithHash = `#${normalizedHex}`;
    if (normalizedWithHash.toLowerCase() === currentColor.toLowerCase()) return;
    const timer = setTimeout(() => {
      updatePalette(normalizedWithHash, 'replace');
    }, DEBOUNCE_DELAY);
    return () => clearTimeout(timer);
  }, [inputValue, currentColor, updatePalette]);

  const handleColorChange = useCallback((e: ChangeEvent<HTMLInputElement>) => {
    const cleanValue = e.target.value.replace(/[^#a-fA-F0-9]/g, '');
    const normalizedValue = cleanValue.startsWith('#')
      ? `#${cleanValue.slice(1).replace(/#/g, '').slice(0, 6)}`
      : cleanValue.replace(/#/g, '').slice(0, 6);
    setInputValue(normalizedValue);
  }, []);

  const handleInputKeyDown = useCallback(
    (e: KeyboardEvent<HTMLInputElement>) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const normalizedHex = normalizeInputHex(inputValue);
      if (!normalizedHex) return;
      updatePalette(`#${normalizedHex}`, 'push');
    },
    [inputValue, updatePalette]
  );

  const handleCopy = useCallback(async (color: string) => {
    const ok = await copyToClipboard(color);
    if (!ok) { setCopyMessage('Unable to copy color'); return; }
    setCopiedColor(color);
    setCopyMessage(`${color} copied`);
    if (copyColorTimeoutRef.current) clearTimeout(copyColorTimeoutRef.current);
    copyColorTimeoutRef.current = setTimeout(() => {
      setCopiedColor(null);
      setCopyMessage(null);
    }, COPY_TIMEOUT);
  }, []);

  const handleCopyAll = useCallback(async (colors: string[], label: string) => {
    const ok = await copyToClipboard(colors.join(', '));
    if (!ok) { setCopyMessage('Unable to copy colors'); return; }
    setCopiedAll(label);
    setCopyMessage(`${label} palette copied`);
    if (copyAllTimeoutRef.current) clearTimeout(copyAllTimeoutRef.current);
    copyAllTimeoutRef.current = setTimeout(() => {
      setCopiedAll(null);
      setCopyMessage(null);
    }, COPY_TIMEOUT);
  }, []);

  const openDetails = useCallback((color: string) => setDetailColor(color), []);

  /* ---------------- Quick-nav IntersectionObserver ---------------- */
  useEffect(() => {
    if (typeof window === 'undefined' || !('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) {
          setActiveSection(visible[0].target.id.replace('palette-', ''));
        }
      },
      { rootMargin: '-80px 0px -60% 0px' }
    );
    paletteTypes.forEach((type) => {
      const el = document.getElementById(`palette-${type.id}`);
      if (el) observer.observe(el);
    });
    return () => observer.disconnect();
  }, [paletteTypes, isPaletteLoading]);

  const scrollToSection = useCallback((id: string) => {
    const el = document.getElementById(`palette-${id}`);
    if (!el) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  }, []);

  const handleUseAsBase = useCallback(
    (color: string) => {
      updatePalette(color, 'push');
      setDetailColor(null);
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
    },
    [updatePalette]
  );

  const textColorMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const type of paletteTypes) {
      for (const color of type.colors) {
        const key = color.toLowerCase();
        if (!map.has(key)) map.set(key, getTextColor(color));
      }
    }
    return map;
  }, [paletteTypes]);

  const heroText = getTextColor(currentColor);
  const heroRgb = hexToRgb(currentColor);

  useEffect(() => {
    return () => {
      if (copyColorTimeoutRef.current) clearTimeout(copyColorTimeoutRef.current);
      if (copyAllTimeoutRef.current) clearTimeout(copyAllTimeoutRef.current);
      if (paletteLoadTimerRef.current) clearTimeout(paletteLoadTimerRef.current);
    };
  }, []);

  // ✅ Theme classes (CSS-driven, no JS conditionals)
  const mutedText = 'text-gray-500 dark:text-gray-400';
  const strongText = 'text-gray-900 dark:text-white';
  const divider = 'border-gray-200 dark:border-white/10';
  const quietButton =
    'bg-gray-100 hover:bg-gray-200 text-gray-800 dark:bg-white/10 dark:hover:bg-white/20 dark:text-gray-100';

  return (
    <div className="max-w-8xl mx-auto p-3 sm:p-4 md:p-6 min-h-screen bg-white dark:bg-[#090911]">
      {copyMessage && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-lg bg-black/85 text-white text-sm font-medium shadow-xl" role="status" aria-live="polite">
          {copyMessage}
        </div>
      )}

      {isPaletteLoading && (
        <p className="sr-only" role="status">Updating palettes…</p>
      )}

      {/* H1 — state-la irundhu render aagum, DOM manipulation illa */}
      <h1
        id="palette-h1"
        className={`mt-4 sm:mt-6 mb-6 text-2xl sm:text-3xl md:text-4xl font-bold tracking-tight ${strongText}`}
      >
        <span id="palette-h1-name">{currentColorName}</span>
        <span className="ml-2">Color Palettes</span>
        <span
          id="palette-h1-hex"
          className={`ml-3 text-sm sm:text-base font-mono font-normal ${mutedText}`}
        >
          {` ${currentColor}`}
        </span>
      </h1>

      {/* HERO — transition remove pannitten (drag-la lag feel aagaadhu) */}
      <section
        className="relative rounded-3xl px-5 py-8 sm:px-10 sm:py-12 mb-10"
        style={{ backgroundColor: currentColor, color: heroText }}
        aria-label="Base color"
      >
        <div className="absolute top-3 right-3 sm:top-5 sm:right-5 z-10">
          <SocialShare hex={currentColor.replace('#', '').toLowerCase()} colorName={currentColorName} basePath="/color/palettes/" />
        </div>

        <div className="flex flex-col gap-8 sm:flex-row sm:items-end sm:justify-between pt-10 sm:pt-0">
          <div className="min-w-0">
            <label htmlFor="color-hex-input" className="block text-sm font-medium opacity-75 mb-1">
              Base color
            </label>
            <input
              id="color-hex-input"
              type="text"
              value={inputValue}
              onChange={handleColorChange}
              onKeyDown={handleInputKeyDown}
              maxLength={7}
              autoComplete="off"
              spellCheck={false}
              aria-label="HEX color code input"
              className="w-full max-w-[9ch] sm:max-w-none sm:w-[9ch] bg-transparent font-mono font-extrabold text-5xl sm:text-7xl tracking-tight border-0 border-b-2 rounded-none px-0 py-1 focus:outline-none"
              style={{ color: heroText, borderColor: `${heroText}55` }}
              onFocus={(e) => (e.currentTarget.style.borderColor = heroText)}
              onBlur={(e) => (e.currentTarget.style.borderColor = `${heroText}55`)}
            />
            <p className="mt-3 text-sm sm:text-base opacity-80 font-mono">
              {heroRgb ? `rgb(${heroRgb.join(', ')})` : ''}
              <span className="font-sans"> · {paletteTypes.length} palettes</span>
            </p>
            <div className="mt-4">
              <ContrastChips color={currentColor} />
            </div>
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => handleCopy(currentColor)}
              className="inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold transition active:scale-95"
              style={{ backgroundColor: heroText, color: currentColor, outlineColor: heroText }}
              aria-label={copiedColor === currentColor ? 'Copied' : 'Copy HEX code'}
            >
              {copiedColor === currentColor ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              {copiedColor === currentColor ? 'Copied' : 'Copy HEX'}
            </button>
            <label
              htmlFor={COLOR_PICKER_ID}
              className="relative inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold cursor-pointer transition active:scale-95"
              style={{ border: `2px solid ${heroText}`, color: heroText, outlineColor: heroText }}
            >
              <Pipette className="w-4 h-4" aria-hidden="true" />
              Pick a color
              <input
                id={COLOR_PICKER_ID}
                type="color"
                value={currentColor}
                onChange={handlePickerChange}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
              />
            </label>
          </div>
        </div>
      </section>

      {/* VIEW TOGGLE */}
      <div className="flex items-center justify-between mb-6">
        <p className={`text-sm ${mutedText}`}>
          <span className="hidden [@media(hover:hover)]:inline">Hover a color to see its code, click to copy.</span>
          <span className="hidden [@media(hover:none)]:inline">Tap a color for its details.</span>
        </p>
        <div role="group" aria-label="Palette view" className="inline-flex rounded-full p-1 bg-gray-200/70 dark:bg-white/10">
          {([{ id: 'swatches', label: 'Swatches', Icon: Rows3 }, { id: 'gradient', label: 'Gradient', Icon: Blend }] as const).map(({ id, label, Icon }) => {
            const active = viewMode === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setViewMode(id)}
                aria-pressed={active}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-medium ${
                  active
                    ? 'bg-[#7c3aed] text-white'
                    : 'text-gray-600 hover:text-gray-900 dark:text-gray-300 dark:hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4" aria-hidden="true" />
                <span className="hidden sm:inline">{label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* QUICK NAV */}
      {paletteTypes.length > 3 && (
        <nav
          aria-label="Jump to palette"
          className={`sticky top-0 z-30 -mx-3 sm:-mx-4 md:-mx-6 px-3 sm:px-4 md:px-6 py-3 mb-8 backdrop-blur-md border-b ${divider} bg-white/85 dark:bg-[#090911]/80`}
        >
          <ul className="flex gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {paletteTypes.map((type) => {
              const active = activeSection === type.id;
              return (
                <li key={type.id} className="shrink-0">
                  <button
                    type="button"
                    onClick={() => scrollToSection(type.id)}
                    aria-current={active ? 'true' : undefined}
                    className={`rounded-full px-3.5 py-1.5 text-sm font-medium ${
                      active
                        ? 'bg-[#7c3aed] text-white'
                        : 'bg-white text-gray-700 border border-gray-200 hover:bg-gray-100 dark:bg-white/10 dark:text-gray-300 dark:border-transparent dark:hover:bg-white/20'
                    }`}
                  >
                    {type.label}
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>
      )}

      {/* PALETTES — mobile 1, tablet 2, desktop 3 columns */}
      <div
        className="grid grid-cols-1 gap-y-12 md:grid-cols-2 md:gap-x-6 md:gap-y-10"
        aria-busy={isPaletteLoading}
      >
        {isPaletteLoading ? paletteTypes.map((type) => (
          <section
            key={type.id}
            id={`palette-${type.id}`}
            aria-label={`${type.label} palette`}
            className="min-w-0 scroll-mt-20"
          >
            <PaletteSkeleton viewMode={viewMode} />
          </section>
        )) : paletteTypes.map((type) => {
          const hasBase = type.colors.some((c) => c.toLowerCase() === currentColor.toLowerCase());
          const allCopied = copiedAll === type.label;

          return (
            <LazyPaletteSection
              key={type.id} // ✅ currentColor remove — sections unmount aagaadhu
              id={type.id}
              label={type.label}
            >
              {/* Card header — ella card-kum same height */}
              <div className={`flex items-center justify-between gap-3 pb-3 mb-4 border-b ${divider}`}>
                <div className="min-w-0">
                  {/* ✅ h2 (was h3) — h1 → h2 hierarchy */}
                  <h2 className={`text-lg leading-7 font-semibold truncate ${strongText}`} title={type.label}>
                    {type.label}
                  </h2>
                  <p className={`text-sm leading-5 truncate ${mutedText}`}>
                    {type.colors.length} colors{hasBase ? ', includes base' : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopyAll(type.colors, type.label)}
                  className={`shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold ${allCopied ? 'bg-emerald-500 text-white' : quietButton}`}
                >
                  {allCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {allCopied ? 'Copied' : 'Copy all'}
                </button>
              </div>

              <PaletteBody
                typeId={type.id}
                colors={type.colors}
                viewMode={viewMode}
                baseColor={currentColor}
                copiedColor={copiedColor}
                textColorMap={textColorMap}
                onCopy={handleCopy}
                onDetail={openDetails}
              />
            </LazyPaletteSection>
          );
        })}
      </div>

      {detailColor && (
        <ColorDetailsModal color={detailColor} onClose={closeDetails} onUseAsBase={handleUseAsBase} />
      )}

      <div className="mt-12 mb-6">
        <DynamicSocialShare
          hex={currentColor.replace('#', '').toLowerCase()}
          colorName={colorName}
          page="palettes"
        />
      </div>

      {/* Server-rendered internal links (crawlable) */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 md:px-8 pb-16">
        <RelatedPalettes hex={currentColor.replace('#', '').toLowerCase()} colorName={colorName} />
      </div>
    </div>
  );
}