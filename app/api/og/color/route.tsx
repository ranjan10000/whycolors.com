// app/api/og/color/route.tsx
import { ImageResponse } from 'next/og';
import { getColorName, isValidHex, sanitizeHex } from '@/lib/color-utils';
import chroma from 'chroma-js';

export const runtime = 'edge';

const FALLBACK_HEX = '8b5cf6';

type ColorVariant = {
  label: string;
  color: string;
};

function safeHex(
  callback: () => string | null | undefined,
  fallback: string
): string {
  try {
    const result = callback();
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

// Changes only lightness, so hue and saturation are preserved (unlike Lab darken())
function scaleLightness(color: chroma.Color, factor: number): chroma.Color {
  const [h, s, l] = color.hsl();
  return chroma.hsl(
    Number.isFinite(h) ? h : 0,
    Number.isFinite(s) ? s : 0,
    Math.max(0.03, (Number.isFinite(l) ? l : 0.5) * factor)
  );
}

function formatRgb(hex: string): string {
  try {
    const [r, g, b] = chroma(hex).rgb();
    return `rgb(${r}, ${g}, ${b})`;
  } catch {
    return '—';
  }
}

function formatHsl(hex: string): string {
  try {
    const [h, s, l] = chroma(hex).hsl();
    const hue = Number.isFinite(h) ? Math.round(h) : 0;
    return `hsl(${hue}, ${Math.round(s * 100)}%, ${Math.round(l * 100)}%)`;
  } catch {
    return '—';
  }
}

function getColorVariants(hex: string): ColorVariant[] {
  const baseColor = (() => {
    try {
      return chroma(hex);
    } catch {
      return chroma(FALLBACK_HEX);
    }
  })();

  const baseHex = baseColor.hex().toLowerCase();

  return [
    { label: 'DEEP', color: safeHex(() => scaleLightness(baseColor, 0.55).hex(), baseHex) },
    { label: 'BASE', color: baseHex },
    {
      label: 'SOFT',
      color: safeHex(() => chroma.mix(baseColor, '#ffffff', 0.28).hex(), baseHex),
    },
    {
      label: 'TINT',
      color: safeHex(() => chroma.mix(baseColor, '#ffffff', 0.58).hex(), baseHex),
    },
    {
      label: 'GLOW',
      color: safeHex(() => chroma.mix(baseColor, '#ffffff', 0.8).hex(), baseHex),
    },
  ];
}

// Long names need a smaller font so they never overflow the card
function getNameFontSize(name: string): number {
  if (name.length > 22) return 76;
  if (name.length > 16) return 92;
  if (name.length > 11) return 110;
  return 128;
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const cleanHex = getCleanHex(searchParams.get('hex'));
    const fullHex = `#${cleanHex.toUpperCase()}`;

    const colorName = getColorName(fullHex) || 'Color';
    const rgbText = formatRgb(cleanHex);
    const hslText = formatHsl(cleanHex);

    let luminance = 0;
    try {
      const lum = chroma(cleanHex).luminance();
      luminance = Number.isFinite(lum) ? lum : 0;
    } catch {
      luminance = 0;
    }

    // Text colors derive from the background by real contrast
    const isLight = getTextColor(cleanHex) === '#111827';
    const ink = isLight ? '#0b0f19' : '#ffffff';
    const inkSoft = isLight ? 'rgba(11,15,25,0.68)' : 'rgba(255,255,255,0.78)';
    const inkLine = isLight ? 'rgba(11,15,25,0.22)' : 'rgba(255,255,255,0.38)';
    const inkPanel = isLight ? 'rgba(11,15,25,0.07)' : 'rgba(255,255,255,0.14)';

    const baseColor = chroma(cleanHex);
    const bgDeep = safeHex(() => scaleLightness(baseColor, 0.6).hex(), fullHex.toLowerCase());
    const variants = getColorVariants(cleanHex);

    const nameSize = getNameFontSize(colorName);

    const variantChips = variants.map(({ label, color }, idx) => (
      <div
        key={`${label}-${color}`}
        style={{
          width: '84px',
          height: '84px',
          display: 'flex',
          borderRadius: '24px',
          backgroundColor: color,
          border: `3px solid ${inkLine}`,
          marginLeft: idx === 0 ? '0px' : '14px',
        }}
      />
    ));

    return new ImageResponse(
      (
        <div
          style={{
            width: '100%',
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            position: 'relative',
            overflow: 'hidden',
            padding: '52px 64px',
            backgroundColor: fullHex,
            backgroundImage: `linear-gradient(135deg, ${fullHex} 0%, ${fullHex} 45%, ${bgDeep} 100%)`,
            color: ink,
            fontFamily: 'Arial, Helvetica, sans-serif',
          }}
        >
          {/* Decorative rings */}
          <div
            style={{
              position: 'absolute',
              top: '-220px',
              right: '-160px',
              width: '620px',
              height: '620px',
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
              top: '-90px',
              right: '-30px',
              width: '360px',
              height: '360px',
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
              COLOR PROFILE
            </div>
          </div>

          {/* Hero: name + hex */}
          <div
            style={{
              position: 'relative',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            <span
              style={{
                fontSize: '24px',
                fontWeight: 800,
                letterSpacing: '0.18em',
                color: inkSoft,
                marginBottom: '10px',
              }}
            >
              {luminance > 0.5 ? 'LIGHT COLOR' : 'DARK COLOR'}
            </span>

            <h1
              style={{
                margin: 0,
                fontSize: `${nameSize}px`,
                lineHeight: 1,
                fontWeight: 800,
                letterSpacing: '-0.055em',
                maxWidth: '1060px',
              }}
            >
              {colorName}
            </h1>

            <span
              style={{
                marginTop: '14px',
                fontSize: '58px',
                fontWeight: 700,
                fontFamily: 'monospace',
                letterSpacing: '-0.03em',
                color: inkSoft,
              }}
            >
              {fullHex}
            </span>
          </div>

          {/* Bottom: values + tonal chips */}
          <div
            style={{
              position: 'relative',
              display: 'flex',
              alignItems: 'flex-end',
              justifyContent: 'space-between',
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <div style={{ display: 'flex', alignItems: 'center' }}>
                <span
                  style={{
                    width: '70px',
                    fontSize: '20px',
                    fontWeight: 800,
                    letterSpacing: '0.12em',
                    color: inkSoft,
                  }}
                >
                  RGB
                </span>
                <span
                  style={{
                    fontSize: '28px',
                    fontWeight: 700,
                    fontFamily: 'monospace',
                  }}
                >
                  {rgbText}
                </span>
              </div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  marginTop: '10px',
                }}
              >
                <span
                  style={{
                    width: '70px',
                    fontSize: '20px',
                    fontWeight: 800,
                    letterSpacing: '0.12em',
                    color: inkSoft,
                  }}
                >
                  HSL
                </span>
                <span
                  style={{
                    fontSize: '28px',
                    fontWeight: 700,
                    fontFamily: 'monospace',
                  }}
                >
                  {hslText}
                </span>
              </div>
            </div>

            <div style={{ display: 'flex' }}>{variantChips}</div>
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
    console.error(`Failed to generate color OG image: ${message}`);

    return new Response(`Failed: ${message}`, {
      status: 500,
      headers: { 'Content-Type': 'text/plain' },
    });
  }
}