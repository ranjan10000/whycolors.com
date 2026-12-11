// components/SocialShare.tsx
"use client";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import {
  FaTwitter,
  FaFacebook,
  FaLinkedin,
  FaWhatsapp,
  FaPinterest,
} from "react-icons/fa";
import { Share2, Link2, Check } from "lucide-react";

/* ------------------------------------------------------------------ */
/* Types & presets                                                     */
/* ------------------------------------------------------------------ */

const SITE_URL = "https://www.whycolors.com";

/** Page type decides default URL, OG image, title, text and description. */
export type SharePage = "palettes" | "shades" | "color";

interface SocialShareProps {
  /** Hex with or without '#', e.g. "cc66cc" or "#CC66CC" */
  hex: string;
  colorName: string;

  /** Which page is being shared. Default: "palettes" (existing behaviour) */
  page?: SharePage;

  /* ---- Optional overrides (anything you pass wins over the preset) ---- */
  url?: string;
  imageUrl?: string;
  title?: string;
  text?: string; // Twitter / WhatsApp / native share text
  description?: string; // Pinterest description

  /** Add ?utm_source=<platform>&utm_medium=social to social links. Default: true */
  trackUtm?: boolean;
  className?: string;
}

const PAGE_PRESETS: Record<SharePage, { path: string; ogPath: string }> = {
  palettes: { path: "/color/palettes", ogPath: "/api/og/palette" },
  shades: { path: "/shades", ogPath: "/api/og/shades" },
    color: { path: "/color", ogPath: "/api/og/color" },
};

/* ------------------------------------------------------------------ */
/* Colour helpers                                                      */
/* ------------------------------------------------------------------ */

function cleanHexValue(hex: string): string {
  return hex.replace("#", "").trim().toLowerCase();
}

function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const clean = cleanHexValue(hex);
  if (!/^[0-9a-f]{6}$/.test(clean)) return null;
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

function hexToHsl(hex: string): { h: number; s: number; l: number } | null {
  const rgb = hexToRgb(hex);
  if (!rgb) return null;
  const r = rgb.r / 255;
  const g = rgb.g / 255;
  const b = rgb.b / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (max === g) h = ((b - r) / d + 2) / 6;
    else h = ((r - g) / d + 4) / 6;
  }
  return {
    h: Math.round(h * 360),
    s: Math.round(s * 100),
    l: Math.round(l * 100),
  };
}

/* ------------------------------------------------------------------ */
/* Copy builder (title / text / description per page type)             */
/* ------------------------------------------------------------------ */

function buildCopy(
  page: SharePage,
  colorName: string,
  fullHex: string,
  rgb: ReturnType<typeof hexToRgb>,
  hsl: ReturnType<typeof hexToHsl>
) {
  if (page === "shades") {
    return {
      title: `Shades of ${colorName} - ${fullHex}`,
      text: `Explore 100+ shades of ${colorName} (${fullHex}) with tints, tones, and dark variations.`,
      description: `Explore 100+ shades of ${colorName} (${fullHex}) including tints, tones, and dark variations.`,
    };
  }

    if (page === "color") {
    const values =
      rgb && hsl
        ? ` with RGB(${rgb.r}, ${rgb.g}, ${rgb.b}) and HSL(${hsl.h}°, ${hsl.s}%, ${hsl.l}%)`
        : "";

    return {
      title: `${colorName} color - ${fullHex}`,
      text: `${colorName} (${fullHex})${values}. See its color codes, conversions, and matching colors.`,
      description: `Explore ${colorName} (${fullHex})${values}, including color codes, conversions, and matching colors.`,
    };
  }

  // palettes
  const values =
    rgb && hsl
      ? ` — RGB(${rgb.r}, ${rgb.g}, ${rgb.b}), HSL(${hsl.h}°, ${hsl.s}%, ${hsl.l}%)`
      : "";

  return {
    title: `${colorName} Color Palettes (${fullHex})`,
    text: `Explore ${colorName} (${fullHex})${values}. Discover its shades, tints, tones, palettes, complementary colors, and harmonies.`,
    description:
      rgb && hsl
        ? `Explore ${colorName} (${fullHex}) with RGB(${rgb.r}, ${rgb.g}, ${rgb.b}), HSL(${hsl.h}°, ${hsl.s}%, ${hsl.l}%), color shades, tints, tones, palettes, complementary colors, and harmonious combinations.`
        : `Explore ${colorName} (${fullHex}) with shades, tints, tones, palettes, complementary colors, and harmonious combinations.`,
  };
}

function withUtm(url: string, source: string, enabled: boolean): string {
  if (!enabled || !url) return url;
  const sep = url.includes("?") ? "&" : "?";
  return `${url}${sep}utm_source=${source}&utm_medium=social`;
}

/* ------------------------------------------------------------------ */
/* Component                                                           */
/* ------------------------------------------------------------------ */

export default function SocialShare({
  hex,
  colorName,
  page = "palettes",
  url: explicitUrl,
  imageUrl,
  title: customTitle,
  text: customText,
  description: customDescription,
  trackUtm = true,
  className = "",
}: SocialShareProps) {
  const [copied, setCopied] = useState(false);
  const [canNativeShare, setCanNativeShare] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cleanHex = cleanHexValue(hex);
  const fullHex = `#${cleanHex.toUpperCase()}`;
  const preset = PAGE_PRESETS[page];

  const rgb = useMemo(() => hexToRgb(cleanHex), [cleanHex]);
  const hsl = useMemo(() => hexToHsl(cleanHex), [cleanHex]);

  // Everything below is derived, so hex / page maariname automatic ah update aagum
  const url = useMemo(() => {
    if (explicitUrl) return explicitUrl;
    return cleanHex ? `${SITE_URL}${preset.path}/${cleanHex}` : "";
  }, [explicitUrl, cleanHex, preset.path]);

  const pinImage = useMemo(() => {
    if (imageUrl) return imageUrl;
    return rgb ? `${SITE_URL}${preset.ogPath}?hex=${cleanHex}` : "";
  }, [imageUrl, rgb, cleanHex, preset.ogPath]);

  const copy = useMemo(
    () => buildCopy(page, colorName, fullHex, rgb, hsl),
    [page, colorName, fullHex, rgb, hsl]
  );

  const shareTitle = customTitle ?? copy.title;
  const shareText = customText ?? copy.text;
  const shareDescription = customDescription ?? copy.description;

  useEffect(() => {
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      setCanNativeShare(true);
    }
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const handleNativeShare = useCallback(async () => {
    try {
      await navigator.share({ title: shareTitle, text: shareText, url });
    } catch (err) {
      if ((err as Error)?.name !== "AbortError") {
        console.error("Native share failed:", err);
      }
    }
  }, [shareTitle, shareText, url]);

  const handleCopyLink = useCallback(async () => {
    const markCopied = () => {
      setCopied(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopied(false), 2000);
    };

    try {
      await navigator.clipboard.writeText(url); // clean URL, no utm
      markCopied();
    } catch {
      const textArea = document.createElement("textarea");
      textArea.value = url;
      textArea.style.position = "fixed";
      textArea.style.opacity = "0";
      document.body.appendChild(textArea);
      textArea.select();
      document.execCommand("copy");
      document.body.removeChild(textArea);
      markCopied();
    }
  }, [url]);

  const links = useMemo(() => {
    if (!url) return null;

    const u = (source: string) => encodeURIComponent(withUtm(url, source, trackUtm));
    const text = encodeURIComponent(shareText);
    const desc = encodeURIComponent(shareDescription);
    const media = pinImage ? `&media=${encodeURIComponent(pinImage)}` : "";

    return {
      twitter: `https://twitter.com/intent/tweet?text=${text}&url=${u("twitter")}`,
      facebook: `https://www.facebook.com/sharer/sharer.php?u=${u("facebook")}`,
      linkedin: `https://www.linkedin.com/sharing/share-offsite/?url=${u("linkedin")}`,
      // Pinterest: `media` kudukkalana random image edukkum, so always OG image anuppurom
      pinterest: `https://www.pinterest.com/pin/create/button/?url=${u("pinterest")}${media}&description=${desc}`,
      whatsapp: `https://api.whatsapp.com/send?text=${encodeURIComponent(
        `${shareText} ${withUtm(url, "whatsapp", trackUtm)}`
      )}`,
    };
  }, [url, shareText, shareDescription, pinImage, trackUtm]);

  // Hex illa / invalid na empty placeholder (layout shift avoid)
  if (!url || !links) {
    return <div className="flex justify-center items-center gap-3 h-12" />;
  }

  const baseBtnClass =
    "p-2.5 bg-gray-50 dark:bg-gray-800 text-gray-700 dark:text-gray-300 rounded-full transition-all hover:scale-110 border border-gray-200 dark:border-gray-700";

  const socials = [
    {
      key: "twitter",
      href: links.twitter,
      label: "Share on Twitter",
      Icon: FaTwitter,
      hover:
        "hover:bg-blue-50 dark:hover:bg-blue-900/30 hover:text-blue-500 dark:hover:text-blue-400",
    },
    {
      key: "facebook",
      href: links.facebook,
      label: "Share on Facebook",
      Icon: FaFacebook,
      hover:
        "hover:bg-blue-50 dark:hover:bg-blue-900/30 hover:text-blue-600 dark:hover:text-blue-400",
    },
    {
      key: "linkedin",
      href: links.linkedin,
      label: "Share on LinkedIn",
      Icon: FaLinkedin,
      hover:
        "hover:bg-blue-50 dark:hover:bg-blue-900/30 hover:text-blue-700 dark:hover:text-blue-400",
    },
    {
      key: "pinterest",
      href: links.pinterest,
      label: "Share on Pinterest",
      Icon: FaPinterest,
      hover:
        "hover:bg-red-50 dark:hover:bg-red-900/30 hover:text-red-600 dark:hover:text-red-400",
    },
    {
      key: "whatsapp",
      href: links.whatsapp,
      label: "Share on WhatsApp",
      Icon: FaWhatsapp,
      hover:
        "hover:bg-green-50 dark:hover:bg-green-900/30 hover:text-green-500 dark:hover:text-green-400",
    },
  ];

  const purpleHover =
    "hover:bg-purple-50 dark:hover:bg-purple-900/30 hover:text-purple-600 dark:hover:text-purple-400";

  return (
    <div className={`flex items-center justify-center gap-2.5 flex-wrap ${className}`}>
      {canNativeShare && (
        <button
          type="button"
          onClick={handleNativeShare}
          className={`${baseBtnClass} ${purpleHover}`}
          aria-label="Share"
          title="Share"
        >
          <Share2 className="w-5 h-5" />
        </button>
      )}

      {socials.map(({ key, href, label, Icon, hover }) => (
        <a
          key={key}
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className={`${baseBtnClass} ${hover}`}
          aria-label={label}
          title={label}
        >
          <Icon className="w-5 h-5" />
        </a>
      ))}

      <button
        type="button"
        onClick={handleCopyLink}
        className={`${baseBtnClass} ${purpleHover}`}
        aria-label={copied ? "Copied!" : "Copy link"}
        title={copied ? "Copied!" : "Copy link"}
      >
        {copied ? (
          <Check className="w-5 h-5 text-emerald-500" />
        ) : (
          <Link2 className="w-5 h-5" />
        )}
      </button>
    </div>
  );
}