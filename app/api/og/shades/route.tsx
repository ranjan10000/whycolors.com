// app/api/og/shades/route.tsx
import { ImageResponse } from 'next/og';
import { getColorName, isValidHex, sanitizeHex } from '@/lib/color-utils';
import chroma from 'chroma-js';

export const runtime = 'edge';

const FALLBACK_HEX = '8b5cf6';

// Index 0 = darkest, index 8 = lightest
const SHADE_LABELS = [
  '900', '800', '700', '600', '500', '400', '300', '200', '100',
];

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

function getCleanHex(rawHex: string | null): string {
  const sanitized = sanitizeHex(rawHex || FALLBACK_HEX);
  return sanitized && isValidHex(sanitized)
    ? sanitized.toLowerCase()
    : FALLBACK_HEX;
}

// Picks whichever of dark/white text has the higher contrast on this background
function getTextColor(color: string): string {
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

function createShadeScale(hex: string) {
  let baseColor: chroma.Color;
  try {
    baseColor = chroma(hex);
    baseColor.hex(); // validate
  } catch {
    baseColor = chroma(FALLBACK_HEX);
  }

  const baseHex = baseColor.hex();
  const baseLightness = baseColor.get('hsl.l');
  const normalizedLightness = Number.isFinite(baseLightness)
    ? baseLightness
    : 0.5;

  const baseIndex = Math.max(
    0,
    Math.min(8, Math.round(((normalizedLightness - 0.08) / 0.84) * 8))
  );

  const shades: string[] = [];
  for (let index = 0; index < 9; index += 1) {
    if (index === baseIndex) {
      shades.push(baseHex);
      continue;
    }
    const lightness = 0.08 + (index / 8) * 0.84;
    shades.push(
      safeHex(() => chroma(hex).set('hsl.l', lightness).hex(), baseHex)
    );
  }

  return { shades, baseIndex };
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

    const { shades, baseIndex } = createShadeScale(cleanHex);

    const canvas = getCanvasHex(cleanHex);
    const nameSize = getNameFontSize(colorName);

    const PILL_HEIGHT = 80;
    const OVERLAP = 26;
    // The part of each pill not covered by the next one. Text is centered here.
    const VISIBLE = PILL_HEIGHT - OVERLAP;

    // Lightest first (index 8) down to darkest last (index 0).
    // Later siblings paint on top, so each lower pill covers the bottom
    // edge of the pill above it.
    const order = Array.from({ length: 9 }, (_, i) => 8 - i);

    const pills = order.map((shadeIndex, position) => {
      const color = shades[shadeIndex];
      const textColor = getTextColor(color);
      const isBase = shadeIndex === baseIndex;

      return (
        <div
          key={`${shadeIndex}-${color}`}
          style={{
            width: '560px',
            height: `${PILL_HEIGHT}px`,
            display: 'flex',
            flexDirection: 'column',
            marginTop: position === 0 ? '0px' : `-${OVERLAP}px`,
            padding: '0 44px',
            borderRadius: '999px',
            backgroundColor: color,
            border: '1px solid rgba(255,255,255,0.14)',
            boxShadow: '0 -10px 24px rgba(0,0,0,0.38)',
            color: textColor,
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
                fontSize: '23px',
                fontWeight: 700,
                fontFamily: 'monospace',
                letterSpacing: '-0.02em',
              }}
            >
              {color.toUpperCase()}
            </span>

            <div style={{ display: 'flex', alignItems: 'center' }}>
              {isBase && (
                <div style={{ display: 'flex', alignItems: 'center', marginRight: '18px' }}>
                  <div
                    style={{
                      width: '9px',
                      height: '9px',
                      display: 'flex',
                      borderRadius: '999px',
                      backgroundColor: textColor,
                      marginRight: '8px',
                    }}
                  />
                  <span
                    style={{
                      fontSize: '12px',
                      fontWeight: 800,
                      letterSpacing: '0.18em',
                    }}
                  >
                    BASE
                  </span>
                </div>
              )}
              <span
                style={{
                  fontSize: '16px',
                  fontWeight: 800,
                  letterSpacing: '0.14em',
                  opacity: 0.7,
                }}
              >
                {SHADE_LABELS[shadeIndex]}
              </span>
            </div>
          </div>
        </div>
      );
    });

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
              width: '560px',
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
                SHADES OF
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

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  marginTop: '26px',
                }}
              >
                <span
                  style={{
                    fontSize: '30px',
                    fontWeight: 700,
                    fontFamily: 'monospace',
                    letterSpacing: '0.08em',
                    color: 'rgba(255,255,255,0.85)',
                  }}
                >
                  {fullHex}
                </span>
                <div
                  style={{
                    width: '2px',
                    height: '26px',
                    display: 'flex',
                    backgroundColor: 'rgba(255,255,255,0.30)',
                    margin: '0 20px',
                  }}
                />
                <span
                  style={{
                    fontSize: '20px',
                    fontWeight: 600,
                    letterSpacing: '0.04em',
                    color: 'rgba(255,255,255,0.60)',
                  }}
                >
                  9 tones
                </span>
              </div>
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
    console.error(`Failed to generate shades OG image: ${message}`);

    return new Response('Failed to generate the image', {
      status: 500,
      headers: { 'Content-Type': 'text/plain' },
    });
  }
}