// components/shades/ShadesClient.tsx
'use client';

import {
  useState,
  useMemo,
  useEffect,
  useRef,
  useCallback,
  useDeferredValue,
  memo,
} from 'react';
import type { ChangeEvent, KeyboardEvent, CSSProperties } from 'react';
import { useParams } from 'next/navigation';
import { useColor } from '@/context/ColorContext';
import ShadesFAQ from '@/components/shades/ShadesFAQ';
import DynamicSocialShare from '@/app/DynamicSocialShare';
import SocialShare from '@/components/color/SocialShare';
import RelatedShades from './RelatedShades';
import {
  Copy,
  Check,
  Palette,
  Pipette,
  Search,
  ChevronDown,
  ChevronUp,
  Download,
} from 'lucide-react';
import {
  generateShades,
  type Shade,
  getUniqueColorNames,
} from '@/components/shades/shade-generator';
import { getColorName, getColorFamily } from '@/lib/color-utils';

/* ============================================================
 * CONSTANTS
 * ============================================================ */

const INITIAL_VISIBLE_COUNT = 20;
const COPY_TIMEOUT = 2000;
const DEBOUNCE_DELAY = 300;
const CONTEXT_SYNC_DELAY = 150; // context (global) update drag nirutha aprom

type FilterType = 'all' | 'light' | 'dark' | 'tint' | 'tone' | 'shade';

const FILTER_OPTIONS: FilterType[] = ['all', 'light', 'dark', 'tint', 'tone', 'shade'];

// Offscreen sections paint/layout skip aagum. DOM irukkum, so SEO safe.
const DEFER_PAINT = '[content-visibility:auto] [contain-intrinsic-size:auto_400px]';

const PANEL =
  'rounded-2xl border shadow-xl bg-white/80 border-gray-100 shadow-gray-200/50 dark:bg-gradient-to-b dark:from-[#18182a]/90 dark:to-[#11111d]/90 dark:border-white/10 dark:shadow-black/40 dark:bg-transparent';

/* ============================================================
 * HELPERS
 * ============================================================ */

function cleanHex(value: string | undefined): string | null {
  if (!value) return null;
  const clean = value.replace(/^#/, '').trim().toLowerCase();
  return /^[0-9a-f]{6}$/.test(clean) ? clean : null;
}

function isValidHex(value: string | undefined | null): boolean {
  if (!value) return false;
  return /^[0-9a-f]{6}$/i.test(value.replace(/^#/, '').trim());
}

function normalizeInputHex(value: string): string | null {
  const clean = value.replace('#', '').replace(/[^a-fA-F0-9]/g, '').trim();
  if (clean.length !== 3 && clean.length !== 6) return null;
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  return full.toLowerCase();
}

function srgbToLinear(c: number): number {
  const v = c / 255;
  return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

function getContrastTextColor(hexColor: string): string {
  const clean = hexColor.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance =
    0.2126 * srgbToLinear(r) + 0.7152 * srgbToLinear(g) + 0.0722 * srgbToLinear(b);
  return luminance > 0.179 ? '#111827' : '#ffffff';
}

function getTypeLabel(type: string): string {
  const labels: Record<string, string> = {
    tint: 'Tints (Lighter)',
    shade: 'Shades (Darker)',
    tone: 'Tones (Muted)',
    light: 'Light Variations',
    dark: 'Dark Variations',
  };
  return labels[type] || type;
}

/* ---------- Caches: same color thirumba vandha recompute illa ---------- */

const nameCache = new Map<string, string>();
function cachedColorName(hex: string): string {
  const key = hex.toLowerCase();
  let name = nameCache.get(key);
  if (name === undefined) {
    name = getColorName(key) || '';
    if (nameCache.size > 2000) {
      const first = nameCache.keys().next().value;
      if (first) nameCache.delete(first);
    }
    nameCache.set(key, name);
  }
  return name;
}

const familyCache = new Map<string, string>();
function cachedColorFamily(hex: string): string {
  const key = hex.toLowerCase();
  let family = familyCache.get(key);
  if (family === undefined) {
    family = getColorFamily(key) || '';
    if (familyCache.size > 2000) {
      const first = familyCache.keys().next().value;
      if (first) familyCache.delete(first);
    }
    familyCache.set(key, family);
  }
  return family;
}

const shadesCache = new Map<string, Shade[]>();
function getCachedShades(hex: string): Shade[] {
  const key = hex.toLowerCase();
  const hit = shadesCache.get(key);
  if (hit) return hit;
  const result = generateShades(key, 120);
  if (shadesCache.size > 30) {
    const first = shadesCache.keys().next().value;
    if (first) shadesCache.delete(first);
  }
  shadesCache.set(key, result);
  return result;
}

/* ============================================================
 * PNG EXPORT (module-level: component re-render ku affect aagaadhu)
 * ============================================================ */

function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function downloadShadesPng(opts: {
  shades: Shade[];
  colorName: string;
  fullHex: string;
  hex: string;
}) {
  const { shades, colorName, fullHex, hex } = opts;
  if (shades.length === 0) return;

  const COLS = 5;
  const PADDING = 24;
  const HEADER_HEIGHT = 80;
  const FOOTER_HEIGHT = 56;
  const CELL_W = 200;
  const CELL_H = 148;

  const rows = Math.ceil(shades.length / COLS);
  const canvasW = COLS * CELL_W + PADDING * 2;
  const canvasH = rows * CELL_H + PADDING * 2 + HEADER_HEIGHT + FOOTER_HEIGHT;

  const dpr = 2;
  const canvas = document.createElement('canvas');
  canvas.width = canvasW * dpr;
  canvas.height = canvasH * dpr;

  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas context unavailable');
  ctx.scale(dpr, dpr);

  const isDark = document.documentElement.classList.contains('dark');

  // Background
  ctx.fillStyle = isDark ? '#11111d' : '#ffffff';
  ctx.fillRect(0, 0, canvasW, canvasH);

  // Header
  const headerY = PADDING;
  const swatchSize = 48;

  ctx.fillStyle = fullHex;
  roundedRectPath(ctx, PADDING, headerY, swatchSize, swatchSize, 12);
  ctx.fill();

  const textX = PADDING + swatchSize + 16;
  ctx.fillStyle = isDark ? '#ffffff' : '#111827';
  ctx.font = 'bold 22px system-ui, -apple-system, sans-serif';
  ctx.textBaseline = 'top';
  ctx.fillText(`${colorName} Shades`, textX, headerY + 2);

  ctx.fillStyle = isDark ? '#9ca3af' : '#6b7280';
  ctx.font = '14px system-ui, -apple-system, sans-serif';
  ctx.fillText(
    `${fullHex}  •  ${shades.length} unique named shades`,
    textX,
    headerY + 30
  );

  // Grid
  const gridStartY = PADDING + HEADER_HEIGHT;

  shades.forEach((shade, index) => {
    const col = index % COLS;
    const row = Math.floor(index / COLS);
    const x = PADDING + col * CELL_W;
    const y = gridStartY + row * CELL_H;

    ctx.fillStyle = shade.hex;
    ctx.fillRect(x, y, CELL_W, CELL_H);

    const textColor = getContrastTextColor(shade.hex);
    ctx.fillStyle = textColor;
    ctx.font = 'bold 15px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const maxTextWidth = CELL_W - 24;
    let displayName = shade.name || 'Unnamed';
    if (ctx.measureText(displayName).width > maxTextWidth) {
      while (
        displayName.length > 3 &&
        ctx.measureText(displayName + '…').width > maxTextWidth
      ) {
        displayName = displayName.slice(0, -1);
      }
      displayName += '…';
    }
    ctx.fillText(displayName, x + CELL_W / 2, y + CELL_H / 2 - 8);

    ctx.font = '12px ui-monospace, SFMono-Regular, monospace';
    ctx.globalAlpha = 0.85;
    ctx.fillText(shade.hex.toUpperCase(), x + CELL_W / 2, y + CELL_H / 2 + 16);
    ctx.globalAlpha = 1;
  });

  ctx.textAlign = 'left';

  // Footer watermark
  const footerTop = canvasH - FOOTER_HEIGHT;
  ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(PADDING, footerTop);
  ctx.lineTo(canvasW - PADDING, footerTop);
  ctx.stroke();

  ctx.fillStyle = isDark ? '#9ca3af' : '#6b7280';
  ctx.font = 'bold 15px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('www.whycolors.com', canvasW / 2, footerTop + FOOTER_HEIGHT / 2 - 6);

  ctx.font = '11px system-ui, -apple-system, sans-serif';
  ctx.fillStyle = isDark ? '#6b7280' : '#9ca3af';
  ctx.fillText(
    'Free color tools, shades & palettes',
    canvasW / 2,
    footerTop + FOOTER_HEIGHT / 2 + 14
  );

  // Download
  const safeName = colorName.replace(/[^a-z0-9]+/gi, '-').toLowerCase();
  const link = document.createElement('a');
  link.href = canvas.toDataURL('image/png');
  link.download = `${safeName}-${hex}-shades.png`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  // Cleanup canvas memory
  canvas.width = 0;
  canvas.height = 0;
}

/* ============================================================
 * MEMOIZED CARDS
 * copy state maarumbodhu antha oru card mattum re-render aagum
 * ============================================================ */

interface ShadeItemProps {
  shade: Shade;
  copied: boolean;
  onCopy: (hex: string, id: string) => void;
}

const NamedShadeTile = memo(function NamedShadeTile({ shade, copied, onCopy }: ShadeItemProps) {
  const shadeTextColor = getContrastTextColor(shade.hex);
  const isLightShade = shadeTextColor === '#111827';

  return (
    <li
      className="group relative aspect-[1.35/1] flex items-center justify-center cursor-pointer transition-[transform,box-shadow] duration-300 hover:z-10 hover:scale-[1.03] hover:shadow-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c3aed] focus-visible:ring-offset-2"
      style={{ backgroundColor: shade.hex }}
      title={`${shade.name} - ${shade.hex}`}
      onClick={() => onCopy(shade.hex, shade.id)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onCopy(shade.hex, shade.id);
        }
      }}
    >
      <span
        className="relative z-10 px-3 text-center text-sm sm:text-base font-bold"
        style={{
          color: shadeTextColor,
          textShadow: isLightShade
            ? '0 1px 1px rgba(0,0,0,0.15)'
            : '0 1px 2px rgba(0,0,0,0.5)',
        }}
      >
        {shade.name}
      </span>

      <div
        className={`absolute inset-0 transition-colors duration-300 ${
          isLightShade ? 'group-hover:bg-black/5' : 'group-hover:bg-black/10'
        }`}
        aria-hidden="true"
      />

      <span
        className="absolute bottom-2 left-1/2 -translate-x-1/2 text-[10px] font-medium opacity-0 group-hover:opacity-90 transition-opacity duration-300"
        style={{
          color: shadeTextColor,
          textShadow: isLightShade
            ? '0 1px 1px rgba(0,0,0,0.2)'
            : '0 1px 2px rgba(0,0,0,0.5)',
        }}
      >
        {shade.hex.toUpperCase()}
      </span>

      {copied && (
        <div className="absolute top-2 right-2 z-20">
          <Check
            className="w-4 h-4 drop-shadow-lg"
            style={{ color: isLightShade ? '#059669' : '#34d399' }}
            aria-hidden="true"
          />
        </div>
      )}
    </li>
  );
});

const ShadeCard = memo(function ShadeCard({ shade, copied, onCopy }: ShadeItemProps) {
  return (
    <li className="group relative rounded-xl border overflow-hidden transition-[transform,box-shadow] hover:scale-105 hover:shadow-xl border-gray-200 hover:border-gray-300 dark:border-white/10 dark:hover:border-white/30">
      <div
        className="w-full aspect-square"
        style={{ backgroundColor: shade.hex }}
        aria-hidden="true"
      />

      <div className="p-2 text-center bg-white dark:bg-[#0a0a14]">
        <p
          className="font-mono text-xs font-bold truncate cursor-pointer hover:text-[#7c3aed] transition-colors"
          onClick={() => onCopy(shade.hex, shade.id)}
          title={`Click to copy ${shade.hex}`}
        >
          {shade.hex}
        </p>

        {shade.name && (
          <p
            className="text-[10px] font-semibold truncate mt-0.5 text-gray-500 dark:text-gray-400"
            title={shade.name}
          >
            {shade.name}
          </p>
        )}

        <button
          type="button"
          onClick={() => onCopy(shade.hex, shade.id)}
          className="mt-1 p-1 rounded-md transition-opacity opacity-0 group-hover:opacity-100 focus-visible:opacity-100 hover:bg-gray-100 dark:hover:bg-white/10"
          aria-label={`Copy ${shade.hex}`}
        >
          {copied ? (
            <Check className="w-3 h-3 text-emerald-400" aria-hidden="true" />
          ) : (
            <Copy className="w-3 h-3 text-gray-500 dark:text-gray-400" aria-hidden="true" />
          )}
        </button>
      </div>
    </li>
  );
});

/* ============================================================
 * SKELETON (shades ready aagura varaikum)
 * ============================================================ */

function ShadesSkeleton() {
  const bar = 'bg-gray-200 dark:bg-white/10';
  return (
    <div className="space-y-6 animate-pulse" aria-hidden="true">
      {/* Color names panel */}
      <div className={`p-5 ${PANEL}`}>
        <div className="flex items-center gap-2.5 mb-4">
          <div className={`h-8 w-8 rounded-xl ${bar}`} />
          <div className="space-y-1.5">
            <div className={`h-3.5 w-32 rounded ${bar}`} />
            <div className={`h-3 w-40 rounded ${bar}`} />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {Array.from({ length: 12 }).map((_, i) => (
            <div key={i} className={`h-7 w-24 rounded-xl ${bar}`} />
          ))}
        </div>
      </div>

      {/* Unique shades panel */}
      <div className={`p-4 sm:p-5 ${PANEL}`}>
        <div className="flex items-center gap-2.5 mb-5">
          <div className={`h-8 w-8 rounded-xl ${bar}`} />
          <div className="space-y-1.5">
            <div className={`h-3.5 w-36 rounded ${bar}`} />
            <div className={`h-3 w-48 rounded ${bar}`} />
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 overflow-hidden rounded-xl">
          {Array.from({ length: 10 }).map((_, i) => (
            <div key={i} className={`aspect-[1.35/1] ${bar}`} />
          ))}
        </div>
      </div>

      {/* Shades grid */}
      <div className="space-y-3">
        <div className={`h-5 w-44 rounded ${bar}`} />
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8 gap-3">
          {Array.from({ length: 16 }).map((_, i) => (
            <div key={i} className={`aspect-square rounded-xl ${bar}`} />
          ))}
        </div>
      </div>
    </div>
  );
}

/* ============================================================
 * PROPS
 * ============================================================ */

interface ShadesClientProps {
  colorName?: string;
  colorFamily?: string;
  fullHex?: string;
  initialHex?: string;
}

/* ============================================================
 * COMPONENT
 * ============================================================ */

export default function ShadesClient({
  colorName: propColorName,
  colorFamily: propColorFamily,
  initialHex: propInitialHex,
}: ShadesClientProps) {
  const { currentColor, setColor } = useColor();
  const params = useParams();

  /* ---------- STATE ---------- */
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [filter, setFilter] = useState<FilterType>('all');
  const [showAllNames, setShowAllNames] = useState(false);
  const [showAllShadeNames, setShowAllShadeNames] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);

  // ✅ Local live color: drag pannumbodhu hero udane update (context-ku wait illa)
  const [liveHex, setLiveHex] = useState<string | null>(null);

  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ctxTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  /* ---------- HEX FROM URL ---------- */
  const rawHexFromUrl = params?.hex as string | undefined;

  const hexFromUrl = useMemo(
    () => cleanHex(propInitialHex) ?? cleanHex(rawHexFromUrl),
    [propInitialHex, rawHexFromUrl]
  );

  const isContextReady = useMemo(() => isValidHex(currentColor), [currentColor]);

  /* ============================================================
   * URL -> CONTEXT SYNC (URL maarumbodhu mattum)
   * ============================================================ */
  const lastSyncedUrlRef = useRef<string | null>(null);

  useEffect(() => {
    if (!hexFromUrl) return;
    if (lastSyncedUrlRef.current === hexFromUrl) return;
    lastSyncedUrlRef.current = hexFromUrl;
    if (currentColor !== hexFromUrl) setColor(hexFromUrl);
  }, [hexFromUrl, currentColor, setColor]);

  /* ============================================================
   * HEX RESOLUTION: live (drag) -> context (picker) -> URL -> null
   * ============================================================ */
  const hex = useMemo<string | null>(() => {
    if (liveHex) return liveHex;
    if (isContextReady && currentColor) return currentColor.replace(/^#/, '').toLowerCase();
    if (hexFromUrl) return hexFromUrl;
    return null;
  }, [liveHex, hexFromUrl, isContextReady, currentColor]);

  const fullHex = hex ? `#${hex.toUpperCase()}` : '';

  /* ============================================================
   * INSTANT vs DEFERRED (delay illa)
   * Hero udane maarum. Shades ovvoru color-kum udane generate aagum,
   * low priority-la. Ready aagura varaikum skeleton kaattum.
   * ============================================================ */
  const deferredHex = useDeferredValue(hex);
  const deferredSearch = useDeferredValue(searchTerm);
  const isStale = hex !== deferredHex;

  const colorName = useMemo(() => {
    if (!hex) return propColorName || 'Color';
    return cachedColorName(hex) || propColorName || 'Color';
  }, [hex, propColorName]);

  const colorFamily = useMemo(() => {
    if (!hex) return propColorFamily || 'Color';
    return cachedColorFamily(hex) || propColorFamily || 'Color';
  }, [hex, propColorFamily]);

  const deferredName = useMemo(() => {
    if (!deferredHex) return colorName;
    return cachedColorName(deferredHex) || propColorName || 'Color';
  }, [deferredHex, colorName, propColorName]);

  const deferredFamily = useMemo(() => {
    if (!deferredHex) return colorFamily;
    return cachedColorFamily(deferredHex) || propColorFamily || 'Color';
  }, [deferredHex, colorFamily, propColorFamily]);

  /* ---------- INPUT VALUE ---------- */
  const [inputValue, setInputValue] = useState(fullHex);

  useEffect(() => {
    if (fullHex) setInputValue(fullHex);
  }, [fullHex]);

  /* ============================================================
   * APPLY COLOR
   * 1) local liveHex udane  -> hero instant
   * 2) context (global) aprom -> consumers drag-la re-render aagaadhu
   * ============================================================ */
  const applyColor = useCallback(
    (clean: string) => {
      setLiveHex(clean);
      if (ctxTimerRef.current) clearTimeout(ctxTimerRef.current);
      ctxTimerRef.current = setTimeout(() => {
        ctxTimerRef.current = null;
        setColor(clean);
      }, CONTEXT_SYNC_DELAY);
    },
    [setColor]
  );

  // Context external-ah maaruna (URL / header picker) local override clear
  useEffect(() => {
    if (ctxTimerRef.current) return; // namma own update pending -> clear pannaadhey
    setLiveHex(null);
  }, [currentColor]);

  useEffect(() => {
    return () => {
      if (ctxTimerRef.current) clearTimeout(ctxTimerRef.current);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  /* ---------- Debounced text input ---------- */
  useEffect(() => {
    const normalized = normalizeInputHex(inputValue);
    if (!normalized || normalized === hex) return;
    const timer = setTimeout(() => applyColor(normalized), DEBOUNCE_DELAY);
    return () => clearTimeout(timer);
  }, [inputValue, hex, applyColor]);

  /* ---------- RESET "SHOW ALL" WHEN FILTER/SEARCH CHANGES ---------- */
  useEffect(() => {
    setShowAllNames(false);
    setShowAllShadeNames(false);
  }, [filter, deferredSearch]);

  /* ---------- CONTRAST ---------- */
  const contrastColor = useMemo(
    () => (fullHex ? getContrastTextColor(fullHex) : '#111827'),
    [fullHex]
  );

  /* ---------- FORMAT DATA (cheap, live) ---------- */
  const formatData = useMemo(() => {
    if (!hex) return [];

    const r = parseInt(hex.substring(0, 2), 16);
    const g = parseInt(hex.substring(2, 4), 16);
    const b = parseInt(hex.substring(4, 6), 16);

    const rN = r / 255;
    const gN = g / 255;
    const bN = b / 255;

    const max = Math.max(rN, gN, bN);
    const min = Math.min(rN, gN, bN);
    const delta = max - min;

    let h = 0;
    if (delta !== 0) {
      if (max === rN) h = 60 * (((gN - bN) / delta) % 6);
      else if (max === gN) h = 60 * ((bN - rN) / delta + 2);
      else h = 60 * ((rN - gN) / delta + 4);
    }
    if (h < 0) h += 360;

    const l = (max + min) / 2;
    const s = delta === 0 ? 0 : delta / (1 - Math.abs(2 * l - 1));

    const hsl = `hsl(${Math.round(h)}, ${Math.round(s * 100)}%, ${Math.round(l * 100)}%)`;

    return [
      { label: 'HEX', value: fullHex, format: 'hex' },
      { label: 'RGB', value: `rgb(${r}, ${g}, ${b})`, format: 'rgb' },
      { label: 'HSL', value: hsl, format: 'hsl' },
      { label: 'CSS', value: fullHex, format: 'css' },
    ];
  }, [hex, fullHex]);

  /* ---------- DYNAMIC H1 / BREADCRUMB / TITLE ---------- */
  useEffect(() => {
    if (typeof document === 'undefined' || !fullHex) return;

    const h1Name = document.getElementById('shades-h1-name');
    const h1Hex = document.getElementById('shades-h1-hex');
    if (h1Name) h1Name.textContent = colorName;
    if (h1Hex) h1Hex.textContent = fullHex;

    const dot = document.getElementById('shades-breadcrumb-dot');
    const crumbHex = document.getElementById('shades-breadcrumb-hex');
    if (dot) dot.style.backgroundColor = fullHex;
    if (crumbHex) crumbHex.textContent = fullHex;

    document.title = `Shades of ${colorName} - ${fullHex}`;
  }, [colorName, fullHex]);

  /* ---------- SHADES (deferred + cached) ---------- */
  const allShades = useMemo(
    () => (deferredHex ? getCachedShades(deferredHex) : []),
    [deferredHex]
  );

  const filteredShades = useMemo(() => {
    let shades = allShades;

    const term = deferredSearch.toLowerCase().trim();
    if (term) {
      shades = shades.filter(
        (shade) =>
          shade.hex.toLowerCase().includes(term) ||
          (shade.name && shade.name.toLowerCase().includes(term))
      );
    }

    if (filter !== 'all') {
      shades = shades.filter((shade) => shade.type === filter);
    }

    return shades;
  }, [allShades, deferredSearch, filter]);

  const uniqueNames = useMemo(() => getUniqueColorNames(filteredShades), [filteredShades]);

  const displayedNames = useMemo(
    () => (showAllNames ? uniqueNames : uniqueNames.slice(0, INITIAL_VISIBLE_COUNT)),
    [uniqueNames, showAllNames]
  );

  const hasMoreNames = uniqueNames.length > INITIAL_VISIBLE_COUNT;

  // Single pass: unique shades + name->hex map
  const { uniqueShadesWithNames, nameToHex } = useMemo(() => {
    const shadeMap = new Map<string, Shade>();
    const nameMap = new Map<string, string>();
    for (const shade of filteredShades) {
      if (shade.name && !shadeMap.has(shade.name)) {
        shadeMap.set(shade.name, shade);
        nameMap.set(shade.name, shade.hex);
      }
    }
    return { uniqueShadesWithNames: Array.from(shadeMap.values()), nameToHex: nameMap };
  }, [filteredShades]);

  const displayedUniqueShades = useMemo(
    () =>
      showAllShadeNames
        ? uniqueShadesWithNames
        : uniqueShadesWithNames.slice(0, INITIAL_VISIBLE_COUNT),
    [uniqueShadesWithNames, showAllShadeNames]
  );

  const hasMoreUniqueShades = uniqueShadesWithNames.length > INITIAL_VISIBLE_COUNT;

  const groupedShades = useMemo(() => {
    const groups: Record<string, Shade[]> = {};
    for (const shade of filteredShades) {
      (groups[shade.type] ||= []).push(shade);
    }
    return groups;
  }, [filteredShades]);

  /* ---------- HANDLERS ---------- */
  const handleCopy = useCallback(async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopiedKey(null), COPY_TIMEOUT);
    } catch (error) {
      console.error('Failed to copy:', error);
    }
  }, []);

  // Stable: memo cards re-render aagaadhu
  const handleCopyShade = useCallback(
    (shadeHex: string, id: string) => handleCopy(shadeHex, `shade:${id}`),
    [handleCopy]
  );

  const handlePickerChange = useCallback(
    (e: ChangeEvent<HTMLInputElement>) => {
      const clean = e.target.value.replace(/^#/, '').toLowerCase();
      if (!/^[0-9a-f]{6}$/.test(clean)) return;
      setInputValue(`#${clean.toUpperCase()}`);
      applyColor(clean);
    },
    [applyColor]
  );

  const handleInputChange = useCallback((e: ChangeEvent<HTMLInputElement>) => {
    const cleaned = e.target.value.replace(/[^#a-fA-F0-9]/g, '');
    const value = cleaned.startsWith('#')
      ? `#${cleaned.slice(1).replace(/#/g, '').slice(0, 6)}`
      : cleaned.replace(/#/g, '').slice(0, 6);
    setInputValue(value);
  }, []);

  const handleHexKeyDown = useCallback(
    (e: KeyboardEvent<HTMLInputElement>) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const normalized = normalizeInputHex(inputValue);
      if (normalized) applyColor(normalized);
    },
    [inputValue, applyColor]
  );

  const toggleShowAllNames = useCallback(() => setShowAllNames((p) => !p), []);
  const toggleShowAllShadeNames = useCallback(() => setShowAllShadeNames((p) => !p), []);

  // ✅ Spinner paint aagura varaikum wait pannitu, apram heavy canvas work
  const handleDownloadShades = useCallback(() => {
    if (isDownloading || !deferredHex) return;
    setIsDownloading(true);
    requestAnimationFrame(() => {
      setTimeout(() => {
        try {
          downloadShadesPng({
            shades: uniqueShadesWithNames,
            colorName: deferredName,
            fullHex: `#${deferredHex.toUpperCase()}`,
            hex: deferredHex,
          });
        } catch (err) {
          console.error('Download failed:', err);
        } finally {
          setIsDownloading(false);
        }
      }, 0);
    });
  }, [isDownloading, deferredHex, deferredName, uniqueShadesWithNames]);

  const openPicker = () => document.getElementById('color-picker')?.click();

  /* ============================================================
   * RENDER GUARD
   * ============================================================ */
  if (!hex || !fullHex) return null;

  /* ============================================================
   * RENDER
   * ============================================================ */
  return (
    <div className="min-h-screen p-4 sm:p-6 md:p-8 bg-white text-gray-800 dark:bg-[#090911] dark:text-gray-100">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* ================= HERO (instant) ================= */}
        <header className="relative overflow-hidden border rounded-2xl p-3 sm:p-8 shadow-lg bg-white/90 border-gray-200 dark:bg-[#131322]/80 dark:border-white/10 dark:shadow-2xl">
          {/* ✅ Glow: blur filter illa, radial-gradient (repaint cheap) */}
          <div
            className="absolute -top-24 -left-24 w-72 h-72 rounded-full opacity-20 pointer-events-none"
            style={{
              background: `radial-gradient(circle, ${fullHex} 0%, transparent 70%)`,
            }}
            aria-hidden="true"
          />

          <div className="relative z-10 flex flex-col lg:flex-row items-start lg:items-center gap-8 justify-between">
            <div className="flex flex-col sm:flex-row items-center gap-6 w-full lg:w-auto">
              <div className="relative group flex-shrink-0">
                <div
                  className="w-28 h-28 sm:w-32 sm:h-32 rounded-2xl border cursor-pointer transition-transform duration-300 group-hover:scale-105 group-hover:rotate-1 shadow-[0_12px_40px_-8px_var(--glow),inset_0_1px_1px_rgba(255,255,255,0.5)] dark:shadow-[0_12px_40px_-8px_var(--glow-dark),inset_0_1px_1px_rgba(255,255,255,0.1)] border-gray-200 dark:border-white/20"
                  style={
                    {
                      backgroundColor: fullHex,
                      '--glow': `${fullHex}40`,
                      '--glow-dark': `${fullHex}60`,
                    } as CSSProperties
                  }
                  onClick={openPicker}
                  role="button"
                  tabIndex={0}
                  aria-label="Click to pick a color"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      openPicker();
                    }
                  }}
                />
<div
  className="absolute -top-3 -right-3 z-20 pointer-events-none flex h-9 w-9 items-center justify-center rounded-full shadow-lg border bg-white text-[#7c3aed] border-gray-200 dark:bg-[#0a0a14] dark:text-white dark:border-white/20"
  aria-hidden="true"
>
  <Pipette className="w-4 h-4" />
</div>
                <div className="absolute -bottom-2 right-2 rounded-md px-2 py-0.5 shadow-sm border bg-white border-gray-200 dark:bg-[#0a0a14] dark:border-white/15">
                  <span className="text-[10px] font-mono tracking-wider text-gray-600 dark:text-gray-300">
                    #{hex}
                  </span>
                </div>

                <input
                  id="color-picker"
                  type="color"
                  value={fullHex}
                  onChange={handlePickerChange}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                  aria-label="Choose a color"
                />
              </div>

              <div className="space-y-3 text-center sm:text-left w-full">
                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-3">
                  <div className="relative inline-flex items-center">
                    <label htmlFor="color-hex-input" className="sr-only">
                      Enter HEX color code
                    </label>

                    {/* transition-all remove: bg color drag la lag aagum */}
                    <input
                      id="color-hex-input"
                      type="text"
                      value={inputValue}
                      onChange={handleInputChange}
                      onKeyDown={handleHexKeyDown}
                      spellCheck={false}
                      autoComplete="off"
                      inputMode="text"
                      maxLength={7}
                      className="text-2xl sm:text-4xl font-extrabold rounded-xl px-4 py-1.5 w-44 sm:w-52 focus:outline-none focus:ring-2 focus:ring-[#7c3aed] font-mono shadow-inner border border-gray-200 dark:border-white/20"
                      style={{
                        color: contrastColor,
                        backgroundColor: fullHex,
                        textShadow: '0 1px 2px rgba(0,0,0,0.1)',
                      }}
                      aria-label="HEX color code input"
                    />

                    <button
                      type="button"
                      onClick={() => handleCopy(fullHex, 'fmt:hex')}
                      className="ml-2.5 p-2.5 border rounded-xl active:scale-95 shadow-md bg-gray-100 hover:bg-gray-200 border-gray-200 text-gray-700 dark:bg-white/10 dark:hover:bg-white/20 dark:border-white/10 dark:text-white/90"
                      aria-label={copiedKey === 'fmt:hex' ? 'Copied!' : 'Copy HEX Code'}
                      title="Copy HEX Code"
                    >
                      {copiedKey === 'fmt:hex' ? (
                        <Check className="w-5 h-5 text-emerald-400" aria-hidden="true" />
                      ) : (
                        <Copy className="w-5 h-5" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-center sm:justify-start gap-2.5 flex-wrap">
                  <span className="px-3.5 py-1 border rounded-full text-xs font-semibold tracking-wide bg-gray-100 border-gray-200 text-gray-700 dark:bg-white/10 dark:border-white/10 dark:text-gray-200">
                    {colorFamily} Family
                  </span>

                  <span className="text-sm text-gray-500 dark:text-gray-400">
                    {filteredShades.length} shades, {allShades.length} variations total
                  </span>
                </div>
              </div>
            </div>

            {/* COLOR FORMAT DATA */}
            <div
              className="grid grid-cols-1 md:grid-cols-2 gap-3 w-full lg:w-auto lg:min-w-[320px]"
              role="group"
              aria-label="Color format values"
            >
              {formatData.map((item) => {
                const isCopied = copiedKey === `fmt:${item.format}`;

                return (
                  <div
                    key={item.label}
                    onClick={() => item.value && handleCopy(item.value, `fmt:${item.format}`)}
                    className={`group border rounded-xl p-3 transition-colors bg-gray-50 hover:bg-gray-100 border-gray-200 hover:border-[#7c3aed]/30 dark:bg-white/[0.03] dark:hover:bg-white/[0.08] dark:border-white/10 dark:hover:border-white/30 ${
                      item.value ? 'cursor-pointer' : 'opacity-50 cursor-not-allowed'
                    }`}
                    role="button"
                    tabIndex={item.value ? 0 : -1}
                    aria-label={
                      item.value
                        ? `Copy ${item.label} value ${item.value}`
                        : `${item.label} not available`
                    }
                    onKeyDown={(e) => {
                      if ((e.key === 'Enter' || e.key === ' ') && item.value) {
                        e.preventDefault();
                        handleCopy(item.value, `fmt:${item.format}`);
                      }
                    }}
                  >
                    <div className="flex justify-between items-center mb-1">
                      <span className="text-[10px] font-bold uppercase tracking-widest text-gray-700 dark:text-gray-200">
                        {item.label}
                      </span>
                      {item.value &&
                        (isCopied ? (
                          <Check className="w-3 h-3 text-emerald-400" aria-hidden="true" />
                        ) : (
                          <Copy
                            className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity text-gray-400 dark:text-gray-500"
                            aria-hidden="true"
                          />
                        ))}
                    </div>
                    <p className="font-mono text-xs sm:text-sm font-medium truncate text-gray-800 dark:text-white">
                      {item.value || '—'}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="relative z-10 flex justify-end mt-4 pt-4 border-t border-gray-200 dark:border-white/10">
            <SocialShare hex={deferredHex ?? hex} colorName={deferredName} basePath="/shades/" />
          </div>
        </header>

        {/* ================= HEAVY CONTENT (deferred) ================= */}
        <div className="space-y-6" aria-busy={isStale}>
          {/* SEARCH + FILTER */}
          <div className="flex flex-wrap gap-4 items-center p-4 rounded-xl border bg-white/90 border-gray-200 dark:bg-[#131322]/80 dark:border-white/10">
            <div className="flex-1 min-w-[200px] relative">
              <Search
                className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 dark:text-gray-500"
                aria-hidden="true"
              />
              <input
                type="text"
                placeholder="Search by hex or color name..."
                aria-label="Search shades by hex or color name"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-10 pr-4 py-2 rounded-lg border focus:ring-2 focus:ring-[#7c3aed] outline-none bg-white border-gray-300 text-gray-800 placeholder:text-gray-400 dark:bg-[#0a0a14] dark:border-white/10 dark:text-white dark:placeholder:text-gray-500"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              {FILTER_OPTIONS.map((type) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => setFilter(type)}
                  aria-pressed={filter === type}
                  className={`px-3 py-1.5 rounded-lg text-sm font-medium capitalize transition-colors ${
                    filter === type
                      ? 'bg-[#7c3aed] text-white'
                      : 'bg-gray-100 hover:bg-gray-200 text-gray-600 dark:bg-white/5 dark:hover:bg-white/10 dark:text-gray-300'
                  }`}
                >
                  {type === 'all' ? 'All' : type}
                </button>
              ))}
            </div>
          </div>

          {isStale ? (
            <ShadesSkeleton />
          ) : (
          <>
          {/* COLOR NAMES */}
          {uniqueNames.length > 0 && (
            <div className={`p-5 ${PANEL}`}>
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/10 dark:text-indigo-400">
                    <Palette className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold tracking-wide text-gray-900 dark:text-white">
                      Color Names Found
                    </h2>
                    <p className="text-[11px] text-gray-500 dark:text-gray-400">
                      {uniqueNames.length} distinct shades identified
                    </p>
                  </div>
                </div>

                {hasMoreNames && (
                  <button
                    type="button"
                    onClick={toggleShowAllNames}
                    className="group flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-colors active:scale-95 border bg-indigo-50/80 hover:bg-indigo-100 text-indigo-700 border-indigo-200/60 dark:bg-white/5 dark:hover:bg-white/15 dark:text-indigo-300 dark:border-indigo-500/20"
                    aria-label={showAllNames ? 'Show less names' : 'Show all names'}
                  >
                    <span>{showAllNames ? 'Show Less' : `Show All (${uniqueNames.length})`}</span>
                    {showAllNames ? (
                      <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                  </button>
                )}
              </div>

              <ul
                className="flex flex-wrap gap-2 max-h-[280px] overflow-y-auto pr-1 scrollbar-thin scrollbar-thumb-gray-700 list-none p-0 m-0"
                aria-label="Color names found"
              >
                {displayedNames.map((name) => {
                  const colorHex = nameToHex.get(name) ?? '#888888';
                  return (
                    <li
                      key={`${name}-${colorHex}`}
                      className="group flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-medium transition-[transform,background-color,border-color] duration-200 hover:-translate-y-0.5 border bg-gray-50 hover:bg-white text-gray-700 border-gray-200/80 hover:border-gray-300 hover:shadow-sm dark:bg-[#1e1e32]/80 dark:hover:bg-[#282844] dark:text-gray-200 dark:border-white/5 dark:hover:border-white/20 dark:hover:shadow-none"
                      title={`${name} - ${colorHex}`}
                    >
                      <span
                        className="w-3 h-3 rounded-md flex-shrink-0 shadow-inner"
                        style={{ backgroundColor: colorHex }}
                        aria-hidden="true"
                      />
                      <span className="capitalize tracking-tight">{name}</span>
                    </li>
                  );
                })}
              </ul>

              {hasMoreNames && (
                <div className="mt-3 pt-3 border-t text-[11px] font-medium flex items-center justify-between border-gray-100 text-gray-500 dark:border-white/5 dark:text-gray-400">
                  <span>
                    {showAllNames
                      ? `Showing all ${uniqueNames.length} names`
                      : `Showing ${INITIAL_VISIBLE_COUNT} of ${uniqueNames.length} names`}
                  </span>
                  {!showAllNames && (
                    <button
                      type="button"
                      className="text-indigo-500 hover:underline"
                      onClick={toggleShowAllNames}
                    >
                      + {uniqueNames.length - INITIAL_VISIBLE_COUNT} more
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* UNIQUE SHADES WITH NAMES */}
          {uniqueShadesWithNames.length > 0 && (
            <div className={`p-4 sm:p-5 ${PANEL}`}>
              <div className="flex items-center justify-between mb-5 flex-wrap gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-400">
                    <Palette className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold tracking-wide text-gray-900 dark:text-white">
                      {deferredName} Shades
                    </h2>
                    <p className="text-[11px] text-gray-500 dark:text-gray-400">
                      {uniqueShadesWithNames.length} distinct shades with color names
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={handleDownloadShades}
                    disabled={isDownloading}
                    className="group flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors active:scale-95 disabled:opacity-60 disabled:cursor-not-allowed border bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200/70 dark:bg-emerald-500/15 dark:hover:bg-emerald-500/25 dark:text-emerald-300 dark:border-emerald-500/30"
                    aria-label="Download shades as PNG image"
                    title="Download shades as PNG image"
                  >
                    {isDownloading ? (
                      <>
                        <span
                          className="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin"
                          aria-hidden="true"
                        />
                        <span>Preparing…</span>
                      </>
                    ) : (
                      <>
                        <Download className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Download PNG</span>
                      </>
                    )}
                  </button>

                  {hasMoreUniqueShades && (
                    <button
                      type="button"
                      onClick={toggleShowAllShadeNames}
                      className="group flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-colors active:scale-95 border bg-emerald-50/80 hover:bg-emerald-100 text-emerald-700 border-emerald-200/60 dark:bg-white/5 dark:hover:bg-white/15 dark:text-emerald-300 dark:border-emerald-500/20"
                      aria-label={showAllShadeNames ? 'Show less' : 'Show all unique shades'}
                    >
                      <span>
                        {showAllShadeNames
                          ? 'Show Less'
                          : `Show All (${uniqueShadesWithNames.length})`}
                      </span>
                      {showAllShadeNames ? (
                        <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                    </button>
                  )}
                </div>
              </div>

              <ul
                className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-0 overflow-hidden rounded-xl list-none p-0 m-0"
                aria-label={`${deferredName} shades`}
              >
                {displayedUniqueShades.map((shade) => (
                  <NamedShadeTile
                    key={shade.id}
                    shade={shade}
                    copied={copiedKey === `shade:${shade.id}`}
                    onCopy={handleCopyShade}
                  />
                ))}
              </ul>

              {hasMoreUniqueShades && (
                <div className="mt-3 pt-3 border-t text-[11px] font-medium flex items-center justify-between border-gray-100 text-gray-500 dark:border-white/5 dark:text-gray-400">
                  <span>
                    {showAllShadeNames
                      ? `Showing all ${uniqueShadesWithNames.length} unique shades`
                      : `Showing ${INITIAL_VISIBLE_COUNT} of ${uniqueShadesWithNames.length} unique shades`}
                  </span>
                  {!showAllShadeNames && (
                    <button
                      type="button"
                      className="text-emerald-500 hover:underline"
                      onClick={toggleShowAllShadeNames}
                    >
                      + {uniqueShadesWithNames.length - INITIAL_VISIBLE_COUNT} more
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* SHADES GRID (type wise) */}
          {Object.entries(groupedShades).map(([type, shades]) => (
            <section key={type} className={`space-y-3 ${DEFER_PAINT}`}>
              <h2 className="text-lg font-semibold flex items-center gap-2 text-gray-700 dark:text-gray-200">
                {getTypeLabel(type)}
                <span className="text-sm font-normal text-gray-500 dark:text-gray-400">
                  ({shades.length})
                </span>
              </h2>

              <ul
                className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8 gap-3 list-none p-0 m-0"
                aria-label={`${getTypeLabel(type)} shades`}
              >
                {shades.map((shade) => (
                  <ShadeCard
                    key={shade.id}
                    shade={shade}
                    copied={copiedKey === `shade:${shade.id}`}
                    onCopy={handleCopyShade}
                  />
                ))}
              </ul>
            </section>
          ))}

          {/* EMPTY STATE */}
          {filteredShades.length === 0 && (
            <div className="text-center py-20 text-gray-500 dark:text-gray-400">
              <Palette className="w-12 h-12 mx-auto mb-4 opacity-50" aria-hidden="true" />
              <p className="text-lg font-medium">No shades found</p>
              <p className="text-sm">Try adjusting your search or filter</p>
            </div>
          )}

          {/* STATISTICS FOOTER */}
          <div className="mt-8 p-4 rounded-xl border bg-white/90 border-gray-200 dark:bg-[#131322]/80 dark:border-white/10">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-center">
              {[
                { value: filteredShades.length, label: 'Total Shades' },
                { value: Object.keys(groupedShades).length, label: 'Color Families' },
                { value: uniqueNames.length, label: 'Unique Color Names' },
                { value: allShades.length, label: 'Total Variations' },
              ].map((stat) => (
                <div key={stat.label}>
                  <p className="text-2xl font-bold text-gray-800 dark:text-white">{stat.value}</p>
                  <p className="text-xs text-gray-500 dark:text-gray-400">{stat.label}</p>
                </div>
              ))}
            </div>
          </div>
          </>
          )}
        </div>
      </div>

      <div className={DEFER_PAINT}>
        <ShadesFAQ colorName={deferredName} hex={deferredHex ?? hex} colorFamily={deferredFamily} />
      </div>

      <div className="mt-8">
        <DynamicSocialShare hex={deferredHex ?? hex} colorName={deferredName} page="shades" />
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 md:px-8 pb-16">
        <RelatedShades hex={deferredHex ?? hex} colorName={deferredName} />
      </div>
    </div>
  );
}