'use client';

import { useMemo, useState } from 'react';
import { Code2, Copy, Check } from 'lucide-react';

interface Props {
  hex: string;
  isDark: boolean;
}

function luminance(hex: string) {
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

// Color mela padikka koodiya text color
function textOn(hex: string) {
  const l = luminance(hex);
  return 1.05 / (l + 0.05) >= (l + 0.05) / 0.05 ? '#FFFFFF' : '#000000';
}

// White background-la 4.5:1 contrast varra varaikkum color-ah darken pannum
function inkOnWhite(hex: string) {
  let rgb = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  let out = hex;
  while (1.05 / (luminance(out) + 0.05) < 4.5) {
    rgb = rgb.map((v) => Math.floor(v * 0.9));
    out = rgb.map((v) => v.toString(16).padStart(2, '0')).join('');
  }
  return `#${out.toUpperCase()}`;
}

function buildExamples(hex: string) {
  const color = `#${hex.toUpperCase()}`;
  const on = textOn(hex);
  const ink = inkOnWhite(hex);

  return [
    {
      id: 'button',
      title: 'Buttons',
      html: `<button class="btn">Primary</button>
<button class="btn btn-outline">Outline</button>`,
      css: `.btn {
  padding: 10px 22px;
  border: 2px solid ${color};
  border-radius: 999px;
  background: ${color};
  color: ${on};
  font-weight: 600;
  cursor: pointer;
}
.btn:hover { filter: brightness(0.92); }
.btn-outline {
  background: transparent;
  color: ${ink};
}`,
    },
    {
      id: 'card',
      title: 'Card',
      html: `<div class="card">
  <h3>Card title</h3>
  <p>A simple card with a color accent.</p>
</div>`,
      css: `.card {
  width: 100%;
  max-width: 260px;
  padding: 16px;
  border: 1px solid #E5E7EB;
  border-top: 6px solid ${color};
  border-radius: 12px;
  box-shadow: 0 8px 24px ${color}33;
}
.card h3 { margin: 0 0 6px; color: ${ink}; }
.card p { margin: 0; color: #4B5563; font-size: 14px; }`,
    },
    {
      id: 'badge',
      title: 'Badges',
      html: `<span class="badge">New</span>
<span class="badge badge-soft">Popular</span>`,
      css: `.badge {
  padding: 4px 12px;
  border-radius: 999px;
  background: ${color};
  color: ${on};
  font-size: 13px;
  font-weight: 600;
}
.badge-soft {
  background: ${color}1F;
  color: ${ink};
}`,
    },
    {
      id: 'alert',
      title: 'Alert',
      html: `<div class="alert">
  <strong>Heads up!</strong> Your changes are saved.
</div>`,
      css: `.alert {
  padding: 12px 16px;
  border-left: 4px solid ${color};
  border-radius: 8px;
  background: ${color}1A;
  color: #1F2937;
  font-size: 14px;
}`,
    },
    {
      id: 'input',
      title: 'Input Focus',
      html: `<input class="input" placeholder="Click to focus" />`,
      css: `.input {
  padding: 10px 14px;
  border: 2px solid #D1D5DB;
  border-radius: 10px;
  outline: none;
}
.input:focus {
  border-color: ${color};
  box-shadow: 0 0 0 4px ${color}33;
}`,
    },
    {
      id: 'gradient',
      title: 'Gradient Banner',
      html: `<div class="banner">Gradient Banner</div>`,
      css: `.banner {
  width: 100%;
  padding: 36px 20px;
  border-radius: 14px;
  background: linear-gradient(135deg, ${color}, ${ink});
  color: ${on};
  font-size: 20px;
  font-weight: 700;
  text-align: center;
}`,
    },
  ];
}

// iframe use panradhala site-oda Tailwind styles preview-ah paadhikaadhu
function previewDoc(html: string, css: string) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
*{box-sizing:border-box;font-family:system-ui,sans-serif}
body{margin:0;min-height:100vh;display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:center;padding:14px;background:#FFFFFF}
${css}
</style></head><body>${html}</body></html>`;
}

export default function ColorCssExamples({ hex, isDark }: Props) {
  const examples = useMemo(() => buildExamples(hex), [hex]);
  const [tabs, setTabs] = useState<Record<string, 'html' | 'css'>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const copy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch (err) {
      console.error('Failed to copy:', err);
    }
  };

  const border = isDark ? 'border-white/10' : 'border-gray-200';

  return (
    <section
      className={`border rounded-2xl p-4 shadow-sm ${border} ${isDark ? 'bg-[#131322]/80' : 'bg-white/90'}`}
      aria-labelledby="css-examples-title"
    >
      <h2
        id="css-examples-title"
        className={`text-lg sm:text-xl font-bold mb-4 flex items-center gap-2 ${isDark ? 'text-white' : 'text-gray-800'}`}
      >
        <Code2 className="w-5 h-5 text-[#7c3aed]" aria-hidden="true" />
        HTML + CSS Examples &amp; Previews
      </h2>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {examples.map(({ id, title, html, css }) => {
          const tab = tabs[id] ?? 'css';
          const code = tab === 'html' ? html : css;
          return (
            <article key={id} className={`min-w-0 flex flex-col border rounded-xl overflow-hidden ${border}`}>
              <h3 className={`px-3 py-2 text-sm font-semibold ${isDark ? 'text-gray-100' : 'text-gray-800'}`}>
                {title}
              </h3>
              <iframe
                title={`${title} preview`}
                srcDoc={previewDoc(html, css)}
                sandbox=""
                loading="lazy"
                className={`w-full h-40 border-y bg-white ${border}`}
              />
              <div className="flex items-center justify-between gap-2 px-3 py-2">
                <div className="flex gap-1">
                  {(['html', 'css'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      aria-pressed={tab === t}
                      onClick={() => setTabs((prev) => ({ ...prev, [id]: t }))}
                      className={`rounded-full px-3 py-1 text-xs font-semibold uppercase ${
                        tab === t ? 'bg-[#7c3aed] text-white' : isDark ? 'text-gray-300' : 'text-gray-600'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => copy(id, code)}
                  aria-label={`Copy ${title} ${tab.toUpperCase()}`}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
                    isDark ? 'bg-white/10 text-gray-100' : 'bg-gray-100 text-gray-800'
                  }`}
                >
                  {copiedId === id ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedId === id ? 'Copied' : 'Copy'}
                </button>
              </div>
              <pre className="h-48 overflow-auto bg-[#0b0b14] text-gray-100 text-xs leading-relaxed p-3">
                <code>{code}</code>
              </pre>
            </article>
          );
        })}
      </div>
    </section>
  );
}
