// app/color/palettes/[hex]/PaletteClient.tsx
'use client';

import { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import type { ChangeEvent, KeyboardEvent } from 'react';

import { useTheme } from '@/contexts/ThemeContext';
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

/* ------------------------------------------------------------------ */
/* Helpers (unchanged)                                                 */
/* ------------------------------------------------------------------ */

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
/* LazyPaletteSection — scroll-ல load ஆகும்                          */
/* ------------------------------------------------------------------ */

function LazyPaletteSection({
  id,
  label,
  isDark,
  viewMode,
  children,
}: {
  id: string;
  label: string;
  isDark: boolean;
  viewMode: ViewMode;
  children: React.ReactNode;
}) {
  const [isVisible, setIsVisible] = useState(false);
  const sectionRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const el = sectionRef.current;
    if (!el || isVisible) return;

    // ✅ IntersectionObserver — screen-க்கு வரும்போது மட்டும்
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          setIsVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '200px 0px' } // ✅ 200px முன்னாடியே (smooth scroll)
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [isVisible]);

  return (
    <section
      ref={sectionRef}
      id={`palette-${id}`}
      aria-label={`${label} palette`}
      className="scroll-mt-20"
    >
      {isVisible ? (
        children
      ) : (
        // 🦴 Placeholder — scroll வரைக்கும் skeleton
        <div className="animate-pulse" aria-hidden="true">
          <div
            className={`flex items-center justify-between pb-3 mb-4 border-b ${
              isDark ? 'border-white/10' : 'border-gray-200'
            }`}
          >
            <div className="flex items-baseline gap-3">
              <div className={`h-5 w-32 rounded ${isDark ? 'bg-white/10' : 'bg-gray-200'}`} />
              <div className={`h-4 w-20 rounded ${isDark ? 'bg-white/10' : 'bg-gray-200'}`} />
            </div>
            <div className={`h-7 w-20 rounded-full ${isDark ? 'bg-white/10' : 'bg-gray-200'}`} />
          </div>
          {viewMode === 'swatches' ? (
            <div className="flex flex-col sm:flex-row overflow-hidden rounded-2xl">
              {[1, 2, 3, 4, 5, 6].map((i) => (
                <div
                  key={i}
                  className={`h-20 sm:h-60 flex-1 ${isDark ? 'bg-white/10' : 'bg-gray-200'}`}
                />
              ))}
            </div>
          ) : (
            <div className={`h-28 sm:h-36 rounded-2xl ${isDark ? 'bg-white/10' : 'bg-gray-200'}`} />
          )}
        </div>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Details modal (unchanged)                                           */
/* ------------------------------------------------------------------ */

interface ColorDetailsModalProps {
  color: string;
  isDark: boolean;
  onClose: () => void;
  onUseAsBase: (color: string) => void;
}

function ColorDetailsModal({ color, isDark, onClose, onUseAsBase }: ColorDetailsModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const name = getColorNameFromHex(color);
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
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={`${name} color details`}
        className={`w-full sm:max-w-sm overflow-hidden rounded-t-3xl sm:rounded-3xl shadow-2xl ${
          isDark ? 'bg-[#14141f] text-white' : 'bg-white text-gray-900'
        }`}
      >
        <div className="relative h-36 flex items-end p-5" style={{ backgroundColor: color, color: textColor }}>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="absolute top-3 right-3 inline-flex items-center justify-center w-9 h-9 rounded-full"
            style={{ backgroundColor: `${textColor}22`, outlineColor: textColor }}
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
          <p className="text-2xl font-bold leading-tight">{name}</p>
        </div>

        <div className="p-5 space-y-2">
          {rows.map(({ key, value }) => (
            <div
              key={key}
              className={`flex items-center justify-between gap-3 rounded-xl px-4 py-2.5 ${isDark ? 'bg-white/5' : 'bg-gray-100'}`}
            >
              <div className="min-w-0">
                <p className={`text-xs ${isDark ? 'text-gray-400' : 'text-gray-500'}`}>{key}</p>
                <p className="font-mono text-sm font-semibold truncate">{value}</p>
              </div>
              <button
                type="button"
                onClick={() => copyValue(key, value)}
                aria-label={`Copy ${key} value`}
                className={`shrink-0 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ${
                  copiedKey === key
                    ? 'bg-emerald-500 text-white'
                    : isDark
                    ? 'bg-white/10 hover:bg-white/20'
                    : 'bg-white hover:bg-gray-200 border border-gray-200'
                }`}
              >
                {copiedKey === key ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedKey === key ? 'Copied' : 'Copy'}
              </button>
            </div>
          ))}

          <div className="pt-2">
            <p className={`text-xs mb-2 ${isDark ? 'text-gray-400' : 'text-gray-500'}`}>Text contrast on this color</p>
            <ContrastChips color={color} />
          </div>

          <button
            type="button"
            onClick={() => onUseAsBase(color)}
            className={`mt-4 flex w-full items-center justify-center rounded-full text-sm font-semibold px-5 py-3 ${
              isDark ? 'bg-white/10 hover:bg-white/20 text-white' : 'bg-gray-100 hover:bg-gray-200 text-gray-900'
            }`}
          >
            Use as base color
          </button>

          <Link
            href={`/color/${cleanHex}`}
            onClick={onClose}
            className="mt-2 flex items-center justify-center rounded-full bg-[#7c3aed] hover:bg-[#6d31d4] text-white text-sm font-semibold px-5 py-3"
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
  const { isDark } = useTheme();

  const [copiedColor, setCopiedColor] = useState<string | null>(null);
  const [copiedAll, setCopiedAll] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>('swatches');
  const [paletteTypes, setPaletteTypes] = useState<PaletteType[]>(initialPaletteTypes);
  const [currentColor, setCurrentColor] = useState<string>(normalizeHex(fullHex));
  const [currentColorName, setCurrentColorName] = useState<string>(colorName);
  const [copyMessage, setCopyMessage] = useState<string | null>(null);
  const [detailColor, setDetailColor] = useState<string | null>(null);
  const closeDetails = useCallback(() => setDetailColor(null), []);
  const [activeSection, setActiveSection] = useState<string | null>(null);
  const [inputValue, setInputValue] = useState<string>(
    `#${normalizeHex(fullHex).replace('#', '').toUpperCase()}`
  );

  const copyColorTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copyAllTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const paletteCache = useRef(new Map<string, PaletteType[]>());
  const currentColorRef = useRef(currentColor);
  const isPickerChangeRef = useRef(false);
  const paletteLoadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    currentColorRef.current = currentColor;
  }, [currentColor]);

  /* ---------------- Dynamic H1 + breadcrumb + title ---------------- */
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const h1Name = document.getElementById('palette-h1-name');
    const h1Hex = document.getElementById('palette-h1-hex');
    const breadcrumbDot = document.getElementById('palette-breadcrumb-dot');
    const breadcrumbHex = document.getElementById('palette-breadcrumb-hex');
    if (h1Name) h1Name.textContent = currentColorName;
    if (h1Hex) h1Hex.textContent = currentColor;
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
        setCurrentColorName(getColorNameFromHex(normalized));
        setPaletteTypes(generatePalettesForColor(normalized));
        setInputValue(display);
        updateBrowserUrl(normalized, historyMode);
      } catch (error) {
        console.error('Error updating palette:', error);
      }
    },
    [generatePalettesForColor, updateBrowserUrl]
  );

  /* ---------------- Picker — instant hero + lazy palettes ---------------- */
  const handlePickerChange = useCallback(
    (e: ChangeEvent<HTMLInputElement>) => {
      const cleanHex = e.target.value.replace('#', '');
      if (!cleanHex || !isValidHex(cleanHex)) return;

      const normalized = normalizeHex(`#${cleanHex}`);
      const display = `#${normalized.replace('#', '').toUpperCase()}`;

      // ✅ INSTANT: hero
      setCurrentColor(normalized);
      setCurrentColorName(getColorNameFromHex(normalized));
      setInputValue(display);

      // ✅ Cache hit → உடனே update
      const cacheKey = normalized.toLowerCase();
      if (paletteCache.current.has(cacheKey)) {
        setPaletteTypes(paletteCache.current.get(cacheKey)!);
        return;
      }

      // ✅ Cache miss → background-ல generate (UI block ஆகாது)
      if (paletteLoadTimerRef.current) clearTimeout(paletteLoadTimerRef.current);
      paletteLoadTimerRef.current = setTimeout(() => {
        setPaletteTypes(generatePalettesForColor(normalized));
      }, 0);
    },
    [generatePalettesForColor]
  );

  /* ---------------- Debounced text input ---------------- */
  useEffect(() => {
    if (isPickerChangeRef.current) {
      isPickerChangeRef.current = false;
      return;
    }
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
  }, [paletteTypes]);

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

  const mutedText = isDark ? 'text-gray-400' : 'text-gray-500';
  const strongText = isDark ? 'text-white' : 'text-gray-900';
  const divider = isDark ? 'border-white/10' : 'border-gray-200';
  const quietButton = isDark
    ? 'bg-white/10 hover:bg-white/20 text-gray-100'
    : 'bg-gray-100 hover:bg-gray-200 text-gray-800';

  return (
    <div className={`max-w-8xl mx-auto p-3 sm:p-4 md:p-6 min-h-screen ${isDark ? 'bg-[#090911]' : 'bg-gray-50'}`}>
      {copyMessage && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-lg bg-black/85 text-white text-sm font-medium shadow-xl" role="status" aria-live="polite">
          {copyMessage}
        </div>
      )}

      {/* HERO */}
      <section
        className="relative rounded-3xl px-5 py-8 sm:px-10 sm:py-12 mb-10 transition-colors duration-300"
        style={{ backgroundColor: currentColor, color: heroText }}
        aria-label="Base color"
      >
        <div className="absolute top-3 right-3 sm:top-5 sm:right-5 z-10">
          <SocialShare hex={currentColor.replace('#', '').toLowerCase()} colorName={currentColorName} />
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
        <p className={`text-sm ${mutedText}`}>Click any color to copy its HEX code.</p>
        <div role="group" aria-label="Palette view" className={`inline-flex rounded-full p-1 ${isDark ? 'bg-white/10' : 'bg-gray-200/70'}`}>
          {([{ id: 'swatches', label: 'Swatches', Icon: Rows3 }, { id: 'gradient', label: 'Gradient', Icon: Blend }] as const).map(({ id, label, Icon }) => {
            const active = viewMode === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setViewMode(id)}
                aria-pressed={active}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-medium ${
                  active ? 'bg-[#7c3aed] text-white' : isDark ? 'text-gray-300 hover:text-white' : 'text-gray-600 hover:text-gray-900'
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
        <nav aria-label="Jump to palette" className={`sticky top-0 z-30 -mx-3 sm:-mx-4 md:-mx-6 px-3 sm:px-4 md:px-6 py-3 mb-8 backdrop-blur-md border-b ${divider} ${isDark ? 'bg-[#090911]/80' : 'bg-gray-50/85'}`}>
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
                      active ? 'bg-[#7c3aed] text-white' : isDark ? 'bg-white/10 text-gray-300 hover:bg-white/20' : 'bg-white text-gray-700 border border-gray-200 hover:bg-gray-100'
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

      {/* ✅ PALETTES — LazyPaletteSection use பண்ணு */}
      <div className="flex flex-col gap-12">
        {paletteTypes.map((type) => {
          const hasBase = type.colors.some((c) => c.toLowerCase() === currentColor.toLowerCase());
          const allCopied = copiedAll === type.label;

          return (
            <LazyPaletteSection
              key={`${type.id}-${currentColor}`}  // ✅ color மாறும்போது reset
              id={type.id}
              label={type.label}
              isDark={isDark}
              viewMode={viewMode}
            >
              <div className={`flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2 pb-3 mb-4 border-b ${divider}`}>
                <div className="flex items-baseline gap-3">
                  <h3 className={`text-lg font-semibold ${strongText}`}>{type.label}</h3>
                  <span className={`text-sm ${mutedText}`}>{type.colors.length} colors{hasBase ? ', includes base' : ''}</span>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopyAll(type.colors, type.label)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold ${allCopied ? 'bg-emerald-500 text-white' : quietButton}`}
                >
                  {allCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {allCopied ? 'Copied' : 'Copy all'}
                </button>
              </div>

              {viewMode === 'swatches' && (
                <div className="flex flex-col sm:flex-row overflow-hidden rounded-2xl">
                  {type.colors.map((color, i) => {
                    const isCopied = copiedColor === color;
                    const isBase = color.toLowerCase() === currentColor.toLowerCase();
                    const textColor = textColorMap.get(color.toLowerCase()) ?? '#17191D';
                    const rgb = hexToRgb(color);
                    const name = getColorNameFromHex(color);
                    return (
                      <div
                        key={`${type.id}-${color}-${i}`}
                        className="group relative h-20 sm:h-60 sm:flex-1 sm:hover:flex-[2.2] sm:focus-within:flex-[2.2] transition-[flex] duration-300 ease-out motion-reduce:transition-none min-w-0"
                        style={{ backgroundColor: color, color: textColor }}
                      >
                        <button type="button" onClick={() => handleCopy(color)} aria-label={`Copy ${color}`} className="absolute inset-0 w-full h-full" style={{ outlineColor: textColor }} />
                        <div className="pointer-events-none absolute inset-0 flex items-end justify-between gap-3 p-3 sm:p-4">
                          {isBase && <span className="absolute top-3 left-3 sm:left-4 text-xs font-semibold px-2 py-0.5 rounded-full" style={{ border: `1px solid ${textColor}` }}>Base</span>}
                          <span className="min-w-0">
                            <span className="block font-mono text-sm sm:text-base font-bold truncate">{color.toUpperCase()}</span>
                            <span className="block text-xs opacity-80 truncate sm:max-h-0 sm:opacity-0 sm:group-hover:max-h-12 sm:group-hover:opacity-80 transition-all duration-300">{name}{rgb ? ` · ${rgb.join(', ')}` : ''}</span>
                          </span>
                          <span className="shrink-0 flex items-center gap-1">
                            <span className="inline-flex items-center justify-center w-8 h-8 rounded-full sm:opacity-0 sm:group-hover:opacity-100" style={{ backgroundColor: `${textColor}22` }} aria-hidden="true">
                              {isCopied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                            </span>
                            <button
                              type="button"
                              onClick={() => setDetailColor(color)}
                              aria-haspopup="dialog"
                              title={`More details about ${color.toUpperCase()}`}
                              aria-label={`More details about ${color.toUpperCase()}`}
                              className="pointer-events-auto inline-flex items-center justify-center w-8 h-8 rounded-full sm:opacity-0 sm:group-hover:opacity-100 hover:scale-110"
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
              )}

              {viewMode === 'gradient' && (
                <div className="w-full overflow-x-auto sm:overflow-visible">
                  <div className="relative h-28 sm:h-36 rounded-2xl overflow-hidden" style={{ background: `linear-gradient(to right, ${type.colors.join(', ')})`, minWidth: `${type.colors.length * 72}px` }}>
                    <div className="absolute inset-0 grid" style={{ gridTemplateColumns: `repeat(${type.colors.length}, 1fr)` }}>
                      {type.colors.map((color, i) => {
                        const isBase = color.toLowerCase() === currentColor.toLowerCase();
                        const isCopied = copiedColor === color;
                        const textColor = textColorMap.get(color.toLowerCase()) ?? '#17191D';
                        return (
                          <div key={`${type.id}-${color}-${i}`} className="group/color relative" style={{ color: textColor }}>
                            <button type="button" onClick={() => handleCopy(color)} aria-label={`Copy ${color}`} className="absolute inset-0 w-full h-full" style={{ outlineColor: textColor }} />
                            <span className="pointer-events-none absolute inset-x-0 bottom-3 text-center text-[11px] sm:text-xs font-mono font-bold opacity-0 group-hover/color:opacity-100 transition-opacity whitespace-nowrap">{isCopied ? 'Copied' : color.toUpperCase()}</span>
                            {isBase && <span className="pointer-events-none absolute top-2 left-2 w-2 h-2 rounded-full" style={{ backgroundColor: textColor }} aria-label="Base color" />}
                            <button
                              type="button"
                              onClick={() => setDetailColor(color)}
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
              )}
            </LazyPaletteSection>
          );
        })}
      </div>

      {detailColor && (
        <ColorDetailsModal color={detailColor} isDark={isDark} onClose={closeDetails} onUseAsBase={handleUseAsBase} />
      )}

      <div className="mt-12 mb-6">
        <DynamicSocialShare
          hex={currentColor.replace('#', '').toLowerCase()}
          colorName={currentColorName}
          imageUrl={`https://www.whycolors.com/api/og/palette?hex=${currentColor.replace('#', '').toLowerCase()}`}
        />
      </div>
    </div>
  );
}