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

/**
 * Safe wrapper: returns fallback if operation fails or returns null.
 */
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

// Changes only lightness, so hue and saturation are preserved (unlike Lab darken())
function scaleLightness(color: chroma.Color, factor: number): chroma.Color {
  const [h, s, l] = color.hsl();
  return chroma.hsl(
    Number.isFinite(h) ? h : 0,
    Number.isFinite(s) ? s : 0,
    Math.max(0.03, (Number.isFinite(l) ? l : 0.5) * factor)
  );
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

  // HSL-based color theory. Hue and saturation stay fixed unless the role
  // (analogous / complement) says otherwise; lightness changes for tones.
  const [rawH, rawS, rawL] = baseColor.hsl();
  const h = Number.isFinite(rawH) ? rawH : 0; // greys have NaN hue
  const s = Number.isFinite(rawS) ? rawS : 0;
  const l = Number.isFinite(rawL) ? rawL : 0.5;

  const shiftHue = (deg: number) => (((h + deg) % 360) + 360) % 360;
  const clamp = (v: number) => Math.max(0.03, Math.min(0.97, v));

  // Proportional lightness so very dark / very light bases still get a visible step
  const darkL = clamp(l * 0.55);
  const lightL = clamp(l + (1 - l) * 0.45);

  const rawColors = [
    { hex: baseHex, label: 'BASE' },
    {
      hex: safeHex(() => chroma.hsl(h, s, darkL).hex(), baseHex),
      label: 'DARK',
    },
    {
      hex: safeHex(() => chroma.hsl(h, s, lightL).hex(), baseHex),
      label: 'LIGHT',
    },
    {
      // Analogous: neighbouring hue, +30°
      hex: safeHex(() => chroma.hsl(shiftHue(30), s, l).hex(), baseHex),
      label: 'ANALOGOUS',
    },
    {
      // Complement: opposite hue, +180°
      hex: safeHex(() => chroma.hsl(shiftHue(180), s, l).hex(), baseHex),
      label: 'COMPLEMENT',
    },
  ];

  return rawColors
    .filter((c) => c && c.hex && c.label)
    .map(({ hex: color, label }) => ({
      hex: color,
      label,
      textColor: getSafeTextColor(color),
    }));
}

function getCleanHex(rawHex: string | null) {
  const sanitized = sanitizeHex(rawHex || FALLBACK_HEX);
  return sanitized && isValidHex(sanitized)
    ? sanitized.toLowerCase()
    : FALLBACK_HEX;
}

// The name sits in a narrow left panel, so long names need a smaller font
function getNameFontSize(name: string): number {
  if (name.length > 18) return 42;
  if (name.length > 13) return 52;
  if (name.length > 8) return 64;
  return 78;
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const cleanHex = getCleanHex(searchParams.get('hex'));
    const fullHex = `#${cleanHex.toUpperCase()}`;
    const colorName = getColorName(fullHex) || 'Color';
    const palette = createPalette(cleanHex);

    if (!palette || palette.length === 0) {
      return new Response('Empty palette', { status: 500 });
    }

    // Left panel uses a deep shade of the base so it never blends into the BASE stripe
    const panelHex = safeHex(
      () => scaleLightness(chroma(cleanHex), 0.3).hex(),
      '#1f1147'
    );
    const panelIsLight = getSafeTextColor(panelHex) === '#111827';
    const ink = panelIsLight ? '#0b0f19' : '#ffffff';
    const inkSoft = panelIsLight ? 'rgba(11,15,25,0.66)' : 'rgba(255,255,255,0.72)';
    const inkLine = panelIsLight ? 'rgba(11,15,25,0.22)' : 'rgba(255,255,255,0.28)';

    const nameSize = getNameFontSize(colorName);

    const stripes = palette.map((swatch, idx) => (
      <div
        key={`${swatch.label}-${idx}`}
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '34px 22px',
          backgroundColor: swatch.hex,
          color: swatch.textColor,
        }}
      >
        <span
          style={{
            fontSize: '17px',
            fontWeight: 800,
            letterSpacing: '0.12em',
            opacity: 0.85,
          }}
        >
          {swatch.label}
        </span>

        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <span
            style={{
              fontSize: '30px',
              fontWeight: 700,
              fontFamily: 'monospace',
              letterSpacing: '-0.03em',
            }}
          >
            {swatch.hex.toUpperCase()}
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
            flexDirection: 'row',
            overflow: 'hidden',
            backgroundColor: panelHex,
            fontFamily: 'Arial, Helvetica, sans-serif',
          }}
        >
          {/* Left panel: identity */}
          <div
            style={{
              width: '420px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              padding: '50px 44px',
              backgroundColor: panelHex,
              color: ink,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center' }}>
              <div
                style={{
                  width: '32px',
                  height: '32px',
                  display: 'flex',
                  borderRadius: '10px',
                  backgroundColor: fullHex,
                  marginRight: '13px',
                }}
              />
              <span
                style={{
                  fontSize: '28px',
                  fontWeight: 800,
                  letterSpacing: '-0.04em',
                }}
              >
                whycolors.com
              </span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <span
                style={{
                  fontSize: '20px',
                  fontWeight: 800,
                  letterSpacing: '0.18em',
                  color: inkSoft,
                  marginBottom: '14px',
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
                  letterSpacing: '-0.055em',
                }}
              >
                {colorName}
              </h1>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  marginTop: '22px',
                }}
              >
                <div
                  style={{
                    width: '30px',
                    height: '30px',
                    display: 'flex',
                    borderRadius: '999px',
                    backgroundColor: fullHex,
                    border: `3px solid ${inkLine}`,
                    marginRight: '12px',
                  }}
                />
                <span
                  style={{
                    fontSize: '34px',
                    fontWeight: 700,
                    fontFamily: 'monospace',
                    letterSpacing: '-0.03em',
                    color: inkSoft,
                  }}
                >
                  {fullHex}
                </span>
              </div>
            </div>

            <span
              style={{
                fontSize: '20px',
                fontWeight: 700,
                color: inkSoft,
              }}
            >
              {`${palette.length} harmonious tones`}
            </span>
          </div>

          {/* Right: palette stripes */}
          <div style={{ flex: 1, display: 'flex', flexDirection: 'row' }}>
            {stripes}
          </div>
        </div>
      ),
      {
        width: 1200,
        height: 630,
        headers: {
          'Cache-Control': 'public, max-age=31536000, immutable',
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