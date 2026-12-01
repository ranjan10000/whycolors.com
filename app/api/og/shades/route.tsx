// app/api/og/shades/route.tsx
import { ImageResponse } from 'next/og';
import { getColorName, isValidHex, sanitizeHex } from '@/lib/color-utils';
import chroma from 'chroma-js';

export const runtime = 'edge';

const FALLBACK_HEX = '8b5cf6';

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

function getCleanHex(rawHex: string | null) {
  const sanitized = sanitizeHex(rawHex || FALLBACK_HEX);
  return sanitized && isValidHex(sanitized)
    ? sanitized.toLowerCase()
    : FALLBACK_HEX;
}

// Picks whichever of dark/white text has the higher contrast on this background
function getTextColor(color: string) {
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

    const progress = index / 8;
    const lightness = 0.08 + progress * 0.84;

    shades.push(
      safeHex(() => chroma(hex).set('hsl.l', lightness).hex(), baseHex)
    );
  }

  return { shades, baseIndex, baseLightness: normalizedLightness };
}

// Title is "Shades of {name}", so size it by total length
function getTitleFontSize(title: string): number {
  if (title.length > 28) return 56;
  if (title.length > 22) return 68;
  if (title.length > 16) return 82;
  return 100;
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);

    const cleanHex = getCleanHex(searchParams.get('hex'));
    const fullHex = `#${cleanHex.toUpperCase()}`;
    const colorName = getColorName(fullHex) || 'Color';

    const { shades, baseIndex } = createShadeScale(cleanHex);

    const shadeLabels = [
      '900', '800', '700', '600', '500', '400', '300', '200', '100',
    ];

    // Hero text colors derive from the base color so contrast is always good
    const isLight = getTextColor(cleanHex) === '#111827';
    const ink = isLight ? '#0b0f19' : '#ffffff';
    const inkSoft = isLight ? 'rgba(11,15,25,0.68)' : 'rgba(255,255,255,0.78)';
    const inkLine = isLight ? 'rgba(11,15,25,0.22)' : 'rgba(255,255,255,0.38)';
    const inkPanel = isLight ? 'rgba(11,15,25,0.07)' : 'rgba(255,255,255,0.14)';

    const bgDeep = safeHex(
      () => scaleLightness(chroma(cleanHex), 0.6).hex(),
      fullHex.toLowerCase()
    );

    const title = `Shades of ${colorName}`;
    const titleSize = getTitleFontSize(title);

    const stripes = shades.map((color, index) => {
      const isBase = index === baseIndex;
      const textColor = getTextColor(color);

      return (
        <div
          key={`${index}-${color}`}
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            padding: '24px 16px',
            backgroundColor: color,
            color: textColor,
          }}
        >
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-start',
            }}
          >
            <span
              style={{
                fontSize: '20px',
                fontWeight: 800,
                letterSpacing: '0.08em',
                opacity: 0.85,
              }}
            >
              {shadeLabels[index]}
            </span>

            {isBase && (
              <span
                style={{
                  display: 'flex',
                  marginTop: '10px',
                  padding: '5px 12px',
                  borderRadius: '999px',
                  backgroundColor: textColor,
                  color: color,
                  fontSize: '15px',
                  fontWeight: 800,
                  letterSpacing: '0.1em',
                }}
              >
                BASE
              </span>
            )}
          </div>

          <span
            style={{
              fontSize: '22px',
              fontWeight: 700,
              fontFamily: 'monospace',
              letterSpacing: '-0.04em',
            }}
          >
            {color.toUpperCase()}
          </span>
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
            flexDirection: 'column',
            overflow: 'hidden',
            backgroundColor: fullHex,
            fontFamily: 'Arial, Helvetica, sans-serif',
          }}
        >
          {/* Top: base color hero */}
          <div
            style={{
              flex: 1,
              position: 'relative',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              overflow: 'hidden',
              padding: '44px 64px 34px',
              backgroundColor: fullHex,
              backgroundImage: `linear-gradient(135deg, ${fullHex} 0%, ${fullHex} 45%, ${bgDeep} 100%)`,
              color: ink,
            }}
          >
            {/* Decorative rings */}
            <div
              style={{
                position: 'absolute',
                top: '-260px',
                right: '-150px',
                width: '560px',
                height: '560px',
                display: 'flex',
                borderRadius: '999px',
                backgroundColor: isLight
                  ? 'rgba(255,255,255,0.28)'
                  : 'rgba(255,255,255,0.10)',
              }}
            />
            <div
              style={{
                position: 'absolute',
                top: '-120px',
                right: '-40px',
                width: '330px',
                height: '330px',
                display: 'flex',
                borderRadius: '999px',
                border: `3px solid ${inkLine}`,
              }}
            />

            {/* Top bar */}
            <div
              style={{
                position: 'relative',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center' }}>
                <div
                  style={{
                    width: '34px',
                    height: '34px',
                    display: 'flex',
                    borderRadius: '11px',
                    backgroundColor: ink,
                    marginRight: '14px',
                  }}
                />
                <span
                  style={{
                    fontSize: '30px',
                    fontWeight: 800,
                    letterSpacing: '-0.04em',
                  }}
                >
                  whycolors.com
                </span>
              </div>

              <div
                style={{
                  display: 'flex',
                  padding: '10px 20px',
                  borderRadius: '999px',
                  backgroundColor: inkPanel,
                  border: `2px solid ${inkLine}`,
                  fontSize: '18px',
                  fontWeight: 800,
                  letterSpacing: '0.16em',
                }}
              >
                SHADE SPECTRUM
              </div>
            </div>

            {/* Hero */}
            <div
              style={{
                position: 'relative',
                display: 'flex',
                flexDirection: 'column',
              }}
            >
              <span
                style={{
                  fontSize: '22px',
                  fontWeight: 800,
                  letterSpacing: '0.18em',
                  color: inkSoft,
                  marginBottom: '8px',
                }}
              >
                TONAL COLOR SYSTEM
              </span>

              <h1
                style={{
                  margin: 0,
                  fontSize: `${titleSize}px`,
                  lineHeight: 1,
                  fontWeight: 800,
                  letterSpacing: '-0.055em',
                  maxWidth: '1070px',
                }}
              >
                {title}
              </h1>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  marginTop: '12px',
                }}
              >
                <span
                  style={{
                    fontSize: '44px',
                    fontWeight: 700,
                    fontFamily: 'monospace',
                    letterSpacing: '-0.03em',
                    color: inkSoft,
                    marginRight: '18px',
                  }}
                >
                  {fullHex}
                </span>

                <span
                  style={{
                    display: 'flex',
                    padding: '7px 16px',
                    borderRadius: '999px',
                    backgroundColor: inkPanel,
                    border: `2px solid ${inkLine}`,
                    fontSize: '17px',
                    fontWeight: 800,
                    letterSpacing: '0.12em',
                  }}
                >
                  {`9 TONES · BASE ${baseIndex + 1} OF 9`}
                </span>
              </div>
            </div>
          </div>

          {/* Bottom: full-width shade strip */}
          <div
            style={{
              height: '230px',
              display: 'flex',
              flexDirection: 'row',
            }}
          >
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
    const message =
      error instanceof Error ? error.message : 'Unknown error';

    console.error(`Failed to generate shades OG image: ${message}`);

    return new Response('Failed to generate the image', {
      status: 500,
      headers: { 'Content-Type': 'text/plain' },
    });
  }
}