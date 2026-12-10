// app/api/og/color/route.tsx
import { ImageResponse } from 'next/og';
import { getColorName, isValidHex, sanitizeHex } from '@/lib/color-utils';
import chroma from 'chroma-js';

export const runtime = 'edge';

const FALLBACK_HEX = '8b5cf6';

type ColorVariant = { label: string; color: string };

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

function isLightColor(color: string): boolean {
  try {
    return chroma.contrast(color, '#ffffff') < chroma.contrast(color, '#111827');
  } catch {
    return false;
  }
}

// Changes only lightness, so hue and saturation are preserved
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
    return `RGB ${r}, ${g}, ${b}`;
  } catch {
    return '';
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
    { label: 'SOFT', color: safeHex(() => chroma.mix(baseColor, '#ffffff', 0.28).hex(), baseHex) },
    { label: 'TINT', color: safeHex(() => chroma.mix(baseColor, '#ffffff', 0.58).hex(), baseHex) },
    { label: 'GLOW', color: safeHex(() => chroma.mix(baseColor, '#ffffff', 0.8).hex(), baseHex) },
  ];
}

function getNameFontSize(name: string): number {
  if (name.length > 22) return 76;
  if (name.length > 16) return 96;
  if (name.length > 11) return 120;
  return 148;
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const cleanHex = getCleanHex(searchParams.get('hex'));
    const fullHex = `#${cleanHex.toUpperCase()}`;

    const colorName = getColorName(fullHex) || 'Color';
    const nameSize = getNameFontSize(colorName);

    const isLight = isLightColor(cleanHex);
    const ink = isLight ? '#0b0f19' : '#ffffff';
    const inkSoft = isLight ? 'rgba(11,15,25,0.60)' : 'rgba(255,255,255,0.70)';
    const inkLine = isLight ? 'rgba(11,15,25,0.18)' : 'rgba(255,255,255,0.30)';

    const baseColor = chroma(cleanHex);
    const bgEdge = safeHex(
      () => scaleLightness(baseColor, isLight ? 0.86 : 0.62).hex(),
      fullHex.toLowerCase()
    );
    const variants = getColorVariants(cleanHex);

    const labelStyle = {
      display: 'flex',
      flex: 1,
      fontSize: '14px',
      fontWeight: 700,
      letterSpacing: '0.22em',
      color: inkSoft,
    } as const;

    return new ImageResponse(
      (
        <div
          style={{
            width: '100%',
            height: '100%',
            display: 'flex',
            position: 'relative',
            overflow: 'hidden',
            backgroundColor: fullHex,
            backgroundImage: `linear-gradient(160deg, ${fullHex} 0%, ${fullHex} 35%, ${bgEdge} 100%)`,
            color: ink,
            fontFamily: 'Arial, Helvetica, sans-serif',
          }}
        >
          {/* Soft light glow: gives depth to the flat color */}
          <div
            style={{
              position: 'absolute',
              top: '-320px',
              left: '-260px',
              width: '1000px',
              height: '1000px',
              display: 'flex',
              borderRadius: '999px',
              backgroundImage: `radial-gradient(circle, rgba(255,255,255,${
                isLight ? 0.5 : 0.24
              }) 0%, rgba(255,255,255,0) 65%)`,
            }}
          />

          {/* Content */}
          <div
            style={{
              position: 'relative',
              width: '100%',
              height: '100%',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              padding: '64px 80px',
            }}
          >
            {/* Top: brand */}
            <div style={{ display: 'flex', alignItems: 'center' }}>
              <div
                style={{
                  width: '14px',
                  height: '14px',
                  display: 'flex',
                  borderRadius: '999px',
                  backgroundColor: ink,
                  marginRight: '14px',
                }}
              />
              <span
                style={{
                  fontSize: '24px',
                  fontWeight: 700,
                  letterSpacing: '0.04em',
                }}
              >
                whycolors.com
              </span>
            </div>

            {/* Middle: name + codes */}
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <h1
                style={{
                  margin: 0,
                  fontSize: `${nameSize}px`,
                  lineHeight: 1,
                  fontWeight: 800,
                  letterSpacing: '-0.05em',
                  maxWidth: '1040px',
                }}
              >
                {colorName}
              </h1>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  marginTop: '28px',
                }}
              >
                <span
                  style={{
                    fontSize: '34px',
                    fontWeight: 700,
                    fontFamily: 'monospace',
                    letterSpacing: '0.08em',
                  }}
                >
                  {fullHex}
                </span>
                <div
                  style={{
                    width: '2px',
                    height: '30px',
                    display: 'flex',
                    backgroundColor: inkLine,
                    margin: '0 24px',
                  }}
                />
                <span
                  style={{
                    fontSize: '24px',
                    fontWeight: 600,
                    fontFamily: 'monospace',
                    color: inkSoft,
                  }}
                >
                  {formatRgb(cleanHex)}
                </span>
              </div>
            </div>

            {/* Bottom: seamless tonal strip + labels */}
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <div
                style={{
                  display: 'flex',
                  width: '100%',
                  height: '56px',
                  borderRadius: '16px',
                  overflow: 'hidden',
                  border: `2px solid ${inkLine}`,
                }}
              >
                {variants.map(({ label, color }) => (
                  <div
                    key={label}
                    style={{ display: 'flex', flex: 1, backgroundColor: color }}
                  />
                ))}
              </div>
              <div style={{ display: 'flex', marginTop: '14px' }}>
                {variants.map(({ label }) => (
                  <span key={label} style={labelStyle}>
                    {label}
                  </span>
                ))}
              </div>
            </div>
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
    console.error(`Failed to generate color OG image: ${message}`);

    return new Response(`Failed: ${message}`, {
      status: 500,
      headers: { 'Content-Type': 'text/plain' },
    });
  }
}