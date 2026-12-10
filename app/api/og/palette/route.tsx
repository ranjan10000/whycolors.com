// app/api/og/palette/route.tsx
import { ImageResponse } from 'next/og';
import { getColorName, isValidHex, sanitizeHex } from '@/lib/color-utils';
import chroma from 'chroma-js';

export const runtime = 'edge';

const FALLBACK_HEX = '8b5cf6';

type PaletteSwatch = {
  hex: string;
  label: string;
  textColor: string;
};

function safeHex(
  fn: () => string | null | undefined,
  fallback: string
): string {
  try {
    const result = fn();
    if (!result || typeof result !== 'string') return fallback;
    if (!/^#[0-9a-fA-F]{6}$/.test(result)) return fallback;
    return result.toLowerCase();
  } catch {
    return fallback;
  }
}

// Picks whichever of dark/white text has the higher contrast on this background
function getSafeTextColor(color: string): string {
  try {
    return chroma.contrast(color, '#ffffff') >= chroma.contrast(color, '#111827')
      ? '#ffffff'
      : '#111827';
  } catch {
    return '#ffffff';
  }
}

function rgba(color: string, alpha: number): string {
  try {
    return chroma(color).alpha(alpha).css();
  } catch {
    return `rgba(139,92,246,${alpha})`;
  }
}

function luminanceOf(color: string): number {
  try {
    const v = chroma(color).luminance();
    return Number.isFinite(v) ? v : 0;
  } catch {
    return 0;
  }
}

function createPalette(hex: string): PaletteSwatch[] {
  let baseColor: chroma.Color;
  try {
    baseColor = chroma(hex);
    baseColor.hex(); // validate
  } catch {
    baseColor = chroma(FALLBACK_HEX);
  }

  const baseHex = baseColor.hex();

  // Greys have NaN hue, so every channel is guarded
  const [rawH, rawS, rawL] = baseColor.hsl();
  const h = Number.isFinite(rawH) ? rawH : 0;
  const s = Number.isFinite(rawS) ? rawS : 0;
  const l = Number.isFinite(rawL) ? rawL : 0.5;

  const shiftHue = (deg: number) => (((h + deg) % 360) + 360) % 360;
  const clamp = (v: number) => Math.max(0.03, Math.min(0.97, v));

  const darkL = clamp(l * 0.55);
  const lightL = clamp(l + (1 - l) * 0.45);

  const rawColors = [
    { hex: baseHex, label: 'BASE' },
    { hex: safeHex(() => chroma.hsl(h, s, darkL).hex(), baseHex), label: 'DARK' },
    { hex: safeHex(() => chroma.hsl(h, s, lightL).hex(), baseHex), label: 'LIGHT' },
    { hex: safeHex(() => chroma.hsl(shiftHue(30), s, l).hex(), baseHex), label: 'ANALOGOUS' },
    { hex: safeHex(() => chroma.hsl(shiftHue(180), s, l).hex(), baseHex), label: 'COMPLEMENT' },
  ];

  return rawColors.map(({ hex: color, label }) => ({
    hex: color,
    label,
    textColor: getSafeTextColor(color),
  }));
}

function getCleanHex(rawHex: string | null): string {
  const sanitized = sanitizeHex(rawHex || FALLBACK_HEX);
  return sanitized && isValidHex(sanitized)
    ? sanitized.toLowerCase()
    : FALLBACK_HEX;
}

// Dark canvas that keeps the base hue
function getCanvasHex(hex: string): string {
  try {
    const [rawH, rawS, rawL] = chroma(hex).hsl();
    const h = Number.isFinite(rawH) ? rawH : 0;
    const s = Number.isFinite(rawS) ? rawS : 0;
    const l = Number.isFinite(rawL) ? rawL : 0.5;
    return chroma
      .hsl(h, Math.min(s, 0.6), Math.max(0.06, Math.min(0.13, l * 0.2)))
      .hex();
  } catch {
    return '#0d0a24';
  }
}

// The name sits in the left column, so long names need a smaller font
function getNameFontSize(name: string): number {
  if (name.length > 18) return 48;
  if (name.length > 13) return 62;
  if (name.length > 8) return 78;
  return 96;
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const cleanHex = getCleanHex(searchParams.get('hex'));
    const fullHex = `#${cleanHex.toUpperCase()}`;
    const colorName = getColorName(fullHex) || 'Color';
    const palette = createPalette(cleanHex);

    const canvas = getCanvasHex(cleanHex);
    const nameSize = getNameFontSize(colorName);

    const PILL_HEIGHT = 128;
    const OVERLAP = 36;
    // The part of each pill not covered by the next one. Text is centered here.
    const VISIBLE = PILL_HEIGHT - OVERLAP;

    // Lightest first, darkest last. Later siblings paint on top of earlier
    // ones, so each lower pill covers the bottom edge of the pill above it.
    const ordered = [...palette].sort(
      (a, b) => luminanceOf(b.hex) - luminanceOf(a.hex)
    );

    const pills = ordered.map((swatch, idx) => (
      <div
        key={`${swatch.label}-${idx}`}
        style={{
          width: '600px',
          height: `${PILL_HEIGHT}px`,
          display: 'flex',
          flexDirection: 'column',
          marginTop: idx === 0 ? '0px' : `-${OVERLAP}px`,
          padding: '0 52px',
          borderRadius: '999px',
          backgroundColor: swatch.hex,
          border: '1px solid rgba(255,255,255,0.12)',
          boxShadow: '0 -12px 28px rgba(0,0,0,0.40)',
          color: swatch.textColor,
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            height: `${VISIBLE}px`,
          }}
        >
          <span
            style={{
              fontSize: '26px',
              fontWeight: 700,
              fontFamily: 'monospace',
              letterSpacing: '-0.02em',
            }}
          >
            {swatch.hex.toUpperCase()}
          </span>
          <span
            style={{
              fontSize: '14px',
              fontWeight: 800,
              letterSpacing: '0.18em',
              opacity: 0.7,
            }}
          >
            {swatch.label}
          </span>
        </div>
      </div>
    ));

    return new ImageResponse(
      (
        <div
          style={{
            width: '100%',
            height: '100%',
            display: 'flex',
            position: 'relative',
            overflow: 'hidden',
            backgroundColor: canvas,
            backgroundImage: `linear-gradient(180deg, ${canvas} 0%, ${canvas} 50%, ${rgba(fullHex, 0.55)} 100%)`,
            color: '#ffffff',
            fontFamily: 'Arial, Helvetica, sans-serif',
          }}
        >
          {/* Left: identity */}
          <div
            style={{
              width: '520px',
              height: '100%',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              padding: '60px 0px 60px 72px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center' }}>
              <div
                style={{
                  width: '14px',
                  height: '14px',
                  display: 'flex',
                  borderRadius: '999px',
                  backgroundColor: fullHex,
                  boxShadow: `0 0 20px ${fullHex}`,
                  marginRight: '14px',
                }}
              />
              <span
                style={{
                  fontSize: '22px',
                  fontWeight: 700,
                  letterSpacing: '0.04em',
                }}
              >
                whycolors.com
              </span>
            </div>

            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                paddingRight: '24px',
              }}
            >
              <span
                style={{
                  fontSize: '15px',
                  fontWeight: 700,
                  letterSpacing: '0.28em',
                  color: 'rgba(255,255,255,0.55)',
                  marginBottom: '18px',
                }}
              >
                COLOR PALETTE
              </span>

              <h1
                style={{
                  margin: 0,
                  fontSize: `${nameSize}px`,
                  lineHeight: 1,
                  fontWeight: 800,
                  letterSpacing: '-0.05em',
                }}
              >
                {colorName}
              </h1>

              <span
                style={{
                  marginTop: '26px',
                  fontSize: '30px',
                  fontWeight: 700,
                  fontFamily: 'monospace',
                  letterSpacing: '0.08em',
                  color: 'rgba(255,255,255,0.85)',
                }}
              >
                {fullHex}
              </span>
            </div>
          </div>

          {/* Right: overlapping pill stack */}
          <div
            style={{
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center',
              alignItems: 'center',
              paddingRight: '24px',
            }}
          >
            {pills}
          </div>
        </div>
      ),
      {
        width: 1200,
        height: 630,
        headers: {
          'Cache-Control':
            process.env.NODE_ENV === 'production'
              ? 'public, max-age=31536000, immutable'
              : 'no-store',
        },
      }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error(`Failed to generate palette OG image: ${message}`);

    return new Response(`Failed: ${message}`, {
      status: 500,
      headers: { 'Content-Type': 'text/plain' },
    });
  }
}