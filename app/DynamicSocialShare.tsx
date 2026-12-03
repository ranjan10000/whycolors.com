"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import {
  FaTwitter,
  FaFacebook,
  FaLinkedin,
  FaWhatsapp,
  FaPinterest,
} from "react-icons/fa";
import { Share2, Check } from "lucide-react";

interface SocialShareProps {
  hex: string;
  colorName: string;
  url?: string;
  imageUrl?: string;
}

function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const clean = hex.replace("#", "").trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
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

export default function SocialShare({
  hex,
  colorName,
  url: explicitUrl,
  imageUrl,
}: SocialShareProps) {
  // ✅ Lazy initializer — first render-லயே URL set
  const [url, setUrl] = useState(() => {
    if (explicitUrl) return explicitUrl;
    const cleanHex = hex.replace('#', '').toLowerCase();
    return cleanHex
      ? `https://www.whycolors.com/color/palettes/${cleanHex}`
      : '';
  });

  const [copied, setCopied] = useState(false);
  const [canNativeShare, setCanNativeShare] = useState(false);

  const rgb = useMemo(() => hexToRgb(hex), [hex]);
  const hsl = useMemo(() => hexToHsl(hex), [hex]);

  // ✅ hex/explicitUrl மாறும்போது URL update
  useEffect(() => {
    const cleanHex = hex.replace("#", "").toLowerCase();
    const builtUrl = cleanHex
      ? `https://www.whycolors.com/color/palettes/${cleanHex}`
      : "";

    const finalUrl = explicitUrl || builtUrl || window.location.href;
    setUrl(finalUrl);

    if (
      typeof navigator !== "undefined" &&
      typeof navigator.share === "function"
    ) {
      setCanNativeShare(true);
    }
  }, [explicitUrl, hex]);

  const shareTitle = `${colorName} ${hex.toUpperCase()}`;

  const shareText = rgb && hsl
    ? `Explore ${colorName} (${hex.toUpperCase()}) — RGB(${rgb.r}, ${rgb.g}, ${rgb.b}), HSL(${hsl.h}°, ${hsl.s}%, ${hsl.l}%). Discover its shades, tints, tones, palettes, complementary colors, and harmonies.`
    : `Explore ${colorName} (${hex.toUpperCase()}) with shades, tints, tones, palettes, complementary colors, and harmonies.`;

  const shareDescription = rgb && hsl
    ? `Explore ${colorName} (${hex.toUpperCase()}) with RGB(${rgb.r}, ${rgb.g}, ${rgb.b}), HSL(${hsl.h}°, ${hsl.s}%, ${hsl.l}%), color shades, tints, tones, palettes, complementary colors, and harmonious combinations.`
    : `Explore ${colorName} (${hex.toUpperCase()}) with shades, tints, tones, palettes, complementary colors, and harmonious combinations.`;

  const handleNativeShare = useCallback(async () => {
    if (!canNativeShare) return;
    try {
      await navigator.share({
        title: shareTitle,
        text: shareText,
        url,
      });
    } catch (err) {
      if ((err as Error)?.name !== "AbortError") {
        console.error("Native share failed:", err);
      }
    }
  }, [canNativeShare, shareTitle, shareText, url]);

  const handleCopyLink = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      const textArea = document.createElement("textarea");
      textArea.value = url;
      document.body.appendChild(textArea);
      textArea.select();
      document.execCommand("copy");
      document.body.removeChild(textArea);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  }, [url]);

  // ✅ url இப்போ first render-லயே set — இது trigger ஆகாது
  if (!url) {
    return <div className="flex justify-center items-center gap-3 h-12" />;
  }

  const encodedUrl = encodeURIComponent(url);
  const encodedText = encodeURIComponent(shareText);
  const encodedDesc = encodeURIComponent(shareDescription);

  // Pinterest scrapes a random page image when `media` is missing, so always
  // send the color's OG image (same one used in the page metadata).
  const pinImage =
    imageUrl ||
    (rgb
      ? `https://www.whycolors.com/api/og/palette?hex=${hex
          .replace("#", "")
          .toLowerCase()}`
      : "");

  const pinterestHref = pinImage
    ? `https://pinterest.com/pin/create/button/?url=${encodedUrl}&media=${encodeURIComponent(pinImage)}&description=${encodedDesc}`
    : `https://pinterest.com/pin/create/button/?url=${encodedUrl}&description=${encodedDesc}`;

  const baseBtnClass =
    "p-2.5 bg-gray-50 dark:bg-gray-800 text-gray-700 dark:text-gray-300 rounded-full transition-all hover:scale-110 border border-gray-200 dark:border-gray-700";

  return (
    <div className="flex items-center justify-center gap-2.5 flex-wrap">
      {canNativeShare ? (
        <button
          onClick={handleNativeShare}
          className={`${baseBtnClass} hover:bg-purple-50 dark:hover:bg-purple-900/30 hover:text-purple-600 dark:hover:text-purple-400`}
          aria-label="Share"
          title="Share"
        >
          <Share2 className="w-5 h-5" />
        </button>
      ) : (
        <button
          onClick={handleCopyLink}
          className={`${baseBtnClass} hover:bg-purple-50 dark:hover:bg-purple-900/30 hover:text-purple-600 dark:hover:text-purple-400`}
          aria-label={copied ? "Copied!" : "Copy link"}
          title={copied ? "Copied!" : "Copy link"}
        >
          {copied ? (
            <Check className="w-5 h-5 text-emerald-500" />
          ) : (
            <Share2 className="w-5 h-5" />
          )}
        </button>
      )}

      <a
        href={`https://twitter.com/intent/tweet?text=${encodedText}&url=${encodedUrl}`}
        target="_blank"
        rel="noopener noreferrer"
        className={`${baseBtnClass} hover:bg-blue-50 dark:hover:bg-blue-900/30 hover:text-blue-500 dark:hover:text-blue-400`}
        aria-label="Share on Twitter"
      >
        <FaTwitter className="w-5 h-5" />
      </a>

      <a
        href={`https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`}
        target="_blank"
        rel="noopener noreferrer"
        className={`${baseBtnClass} hover:bg-blue-50 dark:hover:bg-blue-900/30 hover:text-blue-600 dark:hover:text-blue-400`}
        aria-label="Share on Facebook"
      >
        <FaFacebook className="w-5 h-5" />
      </a>

      <a
        href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodedUrl}`}
        target="_blank"
        rel="noopener noreferrer"
        className={`${baseBtnClass} hover:bg-blue-50 dark:hover:bg-blue-900/30 hover:text-blue-700 dark:hover:text-blue-400`}
        aria-label="Share on LinkedIn"
      >
        <FaLinkedin className="w-5 h-5" />
      </a>

      <a
        href={pinterestHref}
        target="_blank"
        rel="noopener noreferrer"
        className={`${baseBtnClass} hover:bg-red-50 dark:hover:bg-red-900/30 hover:text-red-600 dark:hover:text-red-400`}
        aria-label="Share on Pinterest"
      >
        <FaPinterest className="w-5 h-5" />
      </a>

      <a
        href={`https://api.whatsapp.com/send?text=${encodedText}%20${encodedUrl}`}
        target="_blank"
        rel="noopener noreferrer"
        className={`${baseBtnClass} hover:bg-green-50 dark:hover:bg-green-900/30 hover:text-green-500 dark:hover:text-green-400`}
        aria-label="Share on WhatsApp"
      >
        <FaWhatsapp className="w-5 h-5" />
      </a>
    </div>
  );
}