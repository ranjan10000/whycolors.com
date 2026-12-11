'use client';

import {
  useState,
  useEffect,
  useMemo,
  useCallback,
  useRef,
  useDeferredValue,
  memo,
} from 'react';
import type { ChangeEvent, KeyboardEvent, ReactNode } from 'react';
import { useColor } from '@/context/ColorContext';
import { useTheme } from '@/contexts/ThemeContext';
import RelatedColors from '@/components/color/RelatedColors';
import {
  hexToRgb,
  hexToHsl,
  hexToHsv,
  hexToCmyk,
  getContrastColor,
  getColorName,
  getColorFamily,
  isValidHex,
} from '@/lib/color-utils';
import DynamicSocialShare from '@/app/DynamicSocialShare';
import ColorCssExamples from '@/components/color/ColorCssExamples';
import { Copy, Check, Sliders, Palette, Layers, Pipette } from 'lucide-react';
import ColorWheel from './ColorWheel';
import ColorConversions from './ColorConversions';
import ColorShades from './ColorShades';
import ColorHarmonies from './ColorHarmonies';
import SimilarColors from './SimilarColors';
import GradientGenerator from './GradientGenerator';
import ColorShadesTailwind from './ColorShadesTailwind';
import ColorDynamicFAQ from './ColorDynamicFAQ';
import ColorChart from './ColorChart';
import SocialShare from './SocialShare';

/* ------------------------------------------------------------------ */
/* Memoized heavy children                                             */
/* Typing / copy state maarumbodhu idhellam re-render aagaadhu         */
/* ------------------------------------------------------------------ */

const WheelM = memo(ColorWheel);
const ChartM = memo(ColorChart);
const ConversionsM = memo(ColorConversions);
const ShadesM = memo(ColorShades);
const TailwindM = memo(ColorShadesTailwind);
const HarmoniesM = memo(ColorHarmonies);
const SimilarM = memo(SimilarColors);
const GradientM = memo(GradientGenerator);
const CssExamplesM = memo(ColorCssExamples);
const FaqM = memo(ColorDynamicFAQ);

interface ColorDetailProps {
  hex: string;
  colorName?: string;
  colorFamily?: string;
  rgb?: string | null;
  hsl?: string | null;
  hsv?: string | null;
  cmyk?: string | null;
  contrast?: string;
}

const COPY_TIMEOUT = 2000;
const DEBOUNCE_DELAY = 300;
const CONTEXT_SYNC_DELAY = 150; // context (global) update drag nirutha aprom

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

// Color name cache: oru color-kku oru thadava mattum compute
const nameCache = new Map<string, string>();
function cachedColorName(hex: string): string {
  const key = hex.toLowerCase();
  let name = nameCache.get(key);
  if (name === undefined) {
    name = getColorName(key) || 'Color';
    if (nameCache.size > 2000) {
      const firstKey = nameCache.keys().next().value;
      if (firstKey) nameCache.delete(firstKey);
    }
    nameCache.set(key, name);
  }
  return name;
}

function normalizeInputHex(value: string): string | null {
  const clean = value.replace('#', '').replace(/[^a-fA-F0-9]/g, '').trim();
  if (clean.length !== 3 && clean.length !== 6) return null;
  if (!isValidHex(clean)) return null;
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  return full.toLowerCase();
}

/* ------------------------------------------------------------------ */
/* Theme classes (CSS-driven, no JS conditionals => no theme flash)    */
/* ------------------------------------------------------------------ */

const CARD =
  'border rounded-2xl p-4 shadow-sm bg-white/90 border-gray-200 dark:bg-[#131322]/80 dark:border-white/10';
const H2 = 'text-lg sm:text-xl font-bold mb-4 flex items-center gap-2 text-gray-800 dark:text-white';
// Offscreen sections paint/layout skip aagum, DOM irukkum so SEO safe
const DEFER_PAINT = '[content-visibility:auto] [contain-intrinsic-size:auto_500px]';

function Section({
  id,
  title,
  icon,
  children,
}: {
  id: string;
  title: string;
  icon?: boolean;
  children: ReactNode;
}) {
  return (
    <section className={`${CARD} ${DEFER_PAINT}`} aria-labelledby={id}>
      <h2 id={id} className={H2}>
        {icon && <Palette className="w-4 h-4 text-[#7c3aed]" aria-hidden="true" />}
        {title}
      </h2>
      {children}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Skeleton: heavy sections ready aagura varaikum mela kaattum         */
/* (real sections keela mounted-ah irukkum, so internal state pogaadhu) */
/* ------------------------------------------------------------------ */

function DetailSkeleton() {
  const bar = 'bg-gray-200 dark:bg-white/10';
  return (
    <div
      className="absolute inset-x-0 top-0 z-10 space-y-8 animate-pulse bg-gray-50 dark:bg-[#090911]"
      aria-hidden="true"
    >
      {/* Chart */}
      <div className={CARD}>
        <div className={`h-5 w-48 rounded mb-4 ${bar}`} />
        <div className={`h-48 rounded-xl ${bar}`} />
      </div>

      {/* Conversions */}
      <div className={CARD}>
        <div className={`h-5 w-44 rounded mb-4 ${bar}`} />
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className={`h-14 rounded-xl ${bar}`} />
          ))}
        </div>
      </div>

      {/* Shades & tints */}
      <div className={CARD}>
        <div className={`h-5 w-40 rounded mb-4 ${bar}`} />
        <div className="grid grid-cols-5 sm:grid-cols-10 gap-2">
          {Array.from({ length: 20 }).map((_, i) => (
            <div key={i} className={`aspect-square rounded-lg ${bar}`} />
          ))}
        </div>
      </div>

      {/* Harmonies */}
      <div className={CARD}>
        <div className={`h-5 w-36 rounded mb-4 ${bar}`} />
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className={`h-24 rounded-xl ${bar}`} />
          ))}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Component                                                           */
/* ------------------------------------------------------------------ */

export default function ColorDetail({ hex: initialHex }: ColorDetailProps) {
  const { currentColor, setColor, recentColors, setIsLoading } = useColor();
  // isDark ippo child components ku mattum (ColorChart, CssExamples, FAQ)
  const { isDark } = useTheme();

  const [copiedFormat, setCopiedFormat] = useState<string | null>(null);
  const [inputValue, setInputValue] = useState(`#${initialHex.toUpperCase()}`);

  // ✅ Local live color: drag pannumbodhu hero udane update (context-ku wait illa)
  const [liveHex, setLiveHex] = useState<string | null>(null);

  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ctxTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  /* ---------------- Context ready check ---------------- */
  const isContextReady = useMemo(
    () => Boolean(currentColor && /^[0-9a-f]{6}$/i.test(currentColor)),
    [currentColor]
  );

  // live (drag) -> context (picker) -> initialHex (no flash)
  const hex = liveHex ?? (isContextReady ? currentColor : initialHex);
  const fullHex = `#${hex.toUpperCase()}`;

  /* ---------------- Instant values (hero) ---------------- */
  const colorName = useMemo(() => cachedColorName(hex), [hex]);
  const colorFamily = useMemo(() => getColorFamily(hex) || 'Color', [hex]);
  const rgb = useMemo(() => hexToRgb(hex), [hex]);
  const hsl = useMemo(() => hexToHsl(hex), [hex]);
  const hsv = useMemo(() => hexToHsv(hex), [hex]);
  const cmyk = useMemo(() => hexToCmyk(hex), [hex]);
  const contrastColor = useMemo(() => getContrastColor(hex), [hex]);

  /* ---------------- Deferred values (heavy sections) ----------------
   * Hero udane update aagum (delay illa). Keela irukkura sections
   * low priority la render aagum. Ready aagura varaikum skeleton kaattum.
   * ------------------------------------------------------------------ */
  const deferredHex = useDeferredValue(hex);
  const deferredName = useMemo(() => cachedColorName(deferredHex), [deferredHex]);
  const isStale = hex !== deferredHex;

  /* ---------------- applyColor ----------------
   * 1) local liveHex udane  -> hero + wheel instant
   * 2) context (global) aprom -> other consumers drag-la re-render aagaadhu
   * ------------------------------------------------------------------ */
  const applyColor = useCallback(
    (cleanHex: string) => {
      setLiveHex(cleanHex);
      if (ctxTimerRef.current) clearTimeout(ctxTimerRef.current);
      ctxTimerRef.current = setTimeout(() => {
        ctxTimerRef.current = null;
        setColor(cleanHex);
      }, CONTEXT_SYNC_DELAY);
    },
    [setColor]
  );

  // Context external-ah maaruna (header picker / history) local override clear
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

  /* ---------------- Dynamic H1 + breadcrumb + title ---------------- */
  useEffect(() => {
    if (typeof document === 'undefined') return;

    const h1Name = document.getElementById('color-h1-name');
    const h1Hex = document.getElementById('color-h1-hex');
    if (h1Name) h1Name.textContent = colorName;
    if (h1Hex) h1Hex.textContent = fullHex;

    const dot = document.getElementById('color-breadcrumb-dot');
    const crumbHex = document.getElementById('color-breadcrumb-hex');
    if (dot) dot.style.backgroundColor = fullHex;
    if (crumbHex) crumbHex.textContent = fullHex;

    document.title = `${fullHex} ${colorName} - Color Details, HEX, RGB, Shades & Gradients`;
  }, [colorName, fullHex]);

  // hex maarumbodhu input sync (picker / wheel / history)
  useEffect(() => {
    setInputValue(fullHex);
  }, [fullHex]);

  /* ---------------- URL -> context sync (initialHex maarumbodhu mattum) ----------------
   * currentColor deps la serkka koodaadhu, picker change reset aagidum.
   * Already same color na skip (extra re-render + loading toggle illa).
   * ------------------------------------------------------------------ */
  useEffect(() => {
    if (!initialHex) return;
    const clean = initialHex.replace('#', '').toLowerCase();
    if (!/^[0-9a-f]{6}$/.test(clean)) return;

    // URL maarunaa local override + pending sync clear
    if (ctxTimerRef.current) {
      clearTimeout(ctxTimerRef.current);
      ctxTimerRef.current = null;
    }
    setLiveHex(null);

    if (currentColor === clean) return;

    setIsLoading(true);
    requestAnimationFrame(() => {
      setColor(clean);
      setInputValue(`#${clean.toUpperCase()}`);
      setTimeout(() => setIsLoading(false), 100);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialHex]);

  /* ---------------- Debounced text input ---------------- */
  useEffect(() => {
    const normalized = normalizeInputHex(inputValue);
    if (!normalized || normalized === hex.toLowerCase()) return;
    const timer = setTimeout(() => applyColor(normalized), DEBOUNCE_DELAY);
    return () => clearTimeout(timer);
  }, [inputValue, hex, applyColor]);

  const handleInputChange = useCallback((e: ChangeEvent<HTMLInputElement>) => {
    const cleaned = e.target.value.replace(/[^#a-fA-F0-9]/g, '');
    const value = cleaned.startsWith('#')
      ? `#${cleaned.slice(1).replace(/#/g, '').slice(0, 6)}`
      : cleaned.replace(/#/g, '').slice(0, 6);
    setInputValue(value);
  }, []);

  const handleInputKeyDown = useCallback(
    (e: KeyboardEvent<HTMLInputElement>) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const normalized = normalizeInputHex(inputValue);
      if (normalized) applyColor(normalized);
    },
    [inputValue, applyColor]
  );

  const handlePickerChange = useCallback(
    (e: ChangeEvent<HTMLInputElement>) => {
      const clean = e.target.value.replace('#', '').toLowerCase();
      if (!isValidHex(clean)) return;
      setInputValue(`#${clean.toUpperCase()}`);
      applyColor(clean);
    },
    [applyColor]
  );

  const handleColorWheelChange = useCallback(
    (newHex: string) => {
      const clean = newHex.replace('#', '').toLowerCase();
      if (isValidHex(clean)) applyColor(clean);
    },
    [applyColor]
  );

  const handleColorHistorySelect = useCallback(
    (selected: string) => {
      const clean = selected.replace('#', '').toLowerCase();
      setInputValue(`#${clean.toUpperCase()}`);
      applyColor(clean);
    },
    [applyColor]
  );

  const handleCopy = useCallback(async (text: string, format: string = 'hex') => {
    if (!text || text === '—') return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedFormat(format);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopiedFormat(null), COPY_TIMEOUT);
    } catch (err) {
      console.error('Failed to copy:', err);
    }
  }, []);

  const formatData = [
    { label: 'RGB', value: rgb, format: 'rgb' },
    { label: 'HSL', value: hsl, format: 'hsl' },
    { label: 'HSV', value: hsv, format: 'hsv' },
    { label: 'CMYK', value: cmyk, format: 'cmyk' },
  ];

  const openPicker = () => document.getElementById('color-picker')?.click();

  return (
    <div className="min-h-screen p-4 sm:p-6 md:p-10 selection:bg-[#7c3aed]/20 bg-gray-50 text-gray-800 dark:bg-[#090911] dark:text-gray-100">
      <div className="max-w-7xl mx-auto space-y-8">
        {/* ================= HERO (instant) ================= */}
        <header className="relative overflow-hidden backdrop-blur-xl border rounded-2xl p-3 sm:p-8 shadow-lg bg-white/90 border-gray-200 dark:bg-[#131322]/80 dark:border-white/10">
          {/* ✅ Glow: blur filter illa, radial-gradient (repaint cheap) */}
          <div
            className="absolute -top-24 -left-24 w-72 h-72 rounded-full opacity-20 pointer-events-none"
            style={{
              background: `radial-gradient(circle, ${fullHex} 0%, transparent 70%)`,
            }}
            aria-hidden="true"
          />

          <div className="relative z-10 flex justify-end mb-4">
            <SocialShare hex={deferredHex ?? hex} colorName={deferredName} basePath="/color/" />
          </div>

          <div className="relative z-10 flex flex-col lg:flex-row items-start lg:items-center gap-8 justify-between">
            <div className="flex flex-col sm:flex-row items-center gap-6 w-full lg:w-auto">
              <div className="relative group flex-shrink-0">
                <div
                  className="w-28 h-28 sm:w-32 sm:h-32 rounded-2xl border cursor-pointer transition-transform duration-300 group-hover:scale-105 group-hover:rotate-1 border-gray-200 dark:border-white/20"
                  style={{
                    backgroundColor: fullHex,
                    boxShadow: `0 12px 40px -8px ${fullHex}55`,
                  }}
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

                {/* Pipette badge: idhu color picker-nu theriya */}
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
                    {/* transition-all remove pannitten: bg color drag la smooth lag aagum */}
                    <input
                      id="color-hex-input"
                      type="text"
                      value={inputValue}
                      onChange={handleInputChange}
                      onKeyDown={handleInputKeyDown}
                      maxLength={7}
                      autoComplete="off"
                      spellCheck={false}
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
                      onClick={() => handleCopy(fullHex, 'hex')}
                      className="ml-2.5 p-2.5 border rounded-xl active:scale-95 shadow-md bg-gray-100 hover:bg-gray-200 border-gray-200 text-gray-700 dark:bg-white/10 dark:hover:bg-white/20 dark:border-white/10 dark:text-white/90"
                      aria-label={copiedFormat === 'hex' ? 'Copied!' : 'Copy HEX Code'}
                      title="Copy HEX Code"
                    >
                      {copiedFormat === 'hex' ? (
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
                </div>
              </div>
            </div>

            {/* Color format values */}
            <div
              className="grid grid-cols-1 sm:grid-cols-4 lg:grid-cols-2 gap-3 w-full lg:w-auto min-w-[280px]"
              role="group"
              aria-label="Color format values"
            >
              {formatData.map((item) => (
                <div
                  key={item.label}
                  onClick={() => item.value && handleCopy(item.value, item.format)}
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
                      handleCopy(item.value, item.format);
                    }
                  }}
                >
                  <div className="flex justify-between items-center mb-1">
                    <span className="text-[10px] font-bold uppercase tracking-widest text-gray-700 dark:text-gray-200">
                      {item.label}
                    </span>
                    {item.value &&
                      (copiedFormat === item.format ? (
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
              ))}
            </div>
          </div>
        </header>

        {/* ================= RECENT COLORS ================= */}
        {recentColors.length > 0 && (
          <section
            className="border rounded-2xl p-4 sm:p-5 shadow-sm bg-white/90 border-gray-200 dark:bg-[#131322]/60 dark:border-white/10"
            aria-label="Recent color history"
          >
            <h3 className="text-xs font-semibold uppercase tracking-wider mb-3 flex items-center gap-2 text-gray-700 dark:text-gray-300">
              <Layers className="w-3.5 h-3.5 text-[#7c3aed]" aria-hidden="true" />
              Palette History
            </h3>
            <div className="flex gap-2.5 flex-wrap" role="list">
              {recentColors.map((color, index) => (
                <button
                  key={`${color}-${index}`}
                  type="button"
                  onClick={() => handleColorHistorySelect(color)}
                  className={`relative w-10 h-10 rounded-xl border transition-transform duration-200 hover:scale-110 active:scale-95 focus:outline-none focus:ring-2 focus:ring-[#7c3aed] ${
                    color === hex
                      ? 'border-[#7c3aed] ring-2 ring-[#7c3aed] ring-offset-2 shadow-lg scale-105 ring-offset-white dark:ring-offset-[#090911]'
                      : 'border-gray-200 hover:border-gray-300 dark:border-white/10 dark:hover:border-white/40'
                  }`}
                  style={{ backgroundColor: `#${color}` }}
                  aria-label={`Color ${color.toUpperCase()}`}
                  aria-current={color === hex ? 'true' : 'false'}
                  title={`#${color.toUpperCase()}`}
                  role="listitem"
                />
              ))}
            </div>
          </section>
        )}

        {/* ================= COLOR WHEEL (live hex, interactive) ================= */}
        <section
          className="border rounded-2xl p-2 shadow-sm bg-white/90 border-gray-200 dark:bg-[#131322]/80 dark:border-white/10"
          aria-labelledby="color-wheel-title"
        >
          <div className="flex items-center justify-between mb-6 pb-4 border-b border-gray-200 dark:border-white/10">
            <div className="flex items-center gap-2.5">
              <div
                className="p-2 border rounded-lg bg-[#7c3aed]/10 border-[#7c3aed]/20 text-[#7c3aed] dark:bg-[#8b5cf6]/20 dark:border-[#8b5cf6]/30 dark:text-[#a78bfa]"
                aria-hidden="true"
              >
                <Sliders className="w-5 h-5" />
              </div>
              <div>
                <h2
                  id="color-wheel-title"
                  className="text-lg sm:text-xl font-bold text-gray-800 dark:text-white"
                >
                  Interactive Color Wheel
                </h2>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  Explore hues, lightness, and color harmonies in real-time
                </p>
              </div>
            </div>
            <span className="hidden sm:inline-flex items-center gap-1.5 text-xs px-3 py-1 rounded-full font-medium border text-emerald-600 bg-emerald-50 border-emerald-200 dark:text-emerald-400 dark:bg-emerald-500/10 dark:border-emerald-500/20">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" aria-hidden="true" />
              Synchronized
            </span>
          </div>
          <WheelM hex={hex} onColorChange={handleColorWheelChange} />
        </section>

        {/* ================= HEAVY SECTIONS (deferred hex) =================
         * Real sections always mounted (state + SEO safe).
         * Stale-ah irukkum pothu skeleton mela overlay aagum, height clip.
         * ================================================================ */}
        <div
          className={`relative space-y-8 ${isStale ? 'max-h-[1100px] overflow-hidden' : ''}`}
          aria-busy={isStale}
        >
          {isStale && <DetailSkeleton />}

          <ChartM currentHex={deferredHex} isDark={isDark} onColorSelect={handleColorHistorySelect} />

          <Section id="conversions-title" title="Color Conversions" icon>
            <ConversionsM hex={deferredHex} />
          </Section>

          <Section id="shades-title" title="Shades & Tints" icon>
            <ShadesM hex={deferredHex} />
          </Section>

          <Section id="tailwind-title" title="Tailwind Color Shades" icon>
            <TailwindM hex={deferredHex} />
          </Section>

          <Section id="harmonies-title" title="Color Harmonies">
            <HarmoniesM hex={deferredHex} />
          </Section>

          <Section id="similar-title" title="Similar Colors">
            <SimilarM hex={deferredHex} />
          </Section>

          <Section id="gradient-title" title="Gradient Generator">
            <GradientM hex={deferredHex} />
          </Section>

          <div className={DEFER_PAINT}>
            <CssExamplesM hex={deferredHex} isDark={isDark} />
          </div>

          <div className={DEFER_PAINT}>
            <FaqM hex={deferredHex} colorName={deferredName} isDark={isDark} />
          </div>
        </div>

        <div className="my-6">
          <DynamicSocialShare hex={deferredHex} colorName={deferredName} page="color" />
        </div>
        <RelatedColors hex={deferredHex} colorName={deferredName} />
      </div>
    </div>
  );
}