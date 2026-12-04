'use client';

import { createContext, useContext, useState, useEffect, ReactNode } from 'react';

interface ColorContextType {
  currentColor: string;
  setColor: (color: string) => void;
  recentColors: string[];
  addRecentColor: (color: string) => void;
  isLoading: boolean;
  setIsLoading: (loading: boolean) => void;
}

const ColorContext = createContext<ColorContextType | undefined>(undefined);

interface ColorProviderProps {
  children: ReactNode;
  initialColor?: string; // ✅ pass the URL color here
}

const MAX_RECENT = 10;

// Accepts "#abc", "ABC", "aabbcc", "#AABBCC" and returns "aabbcc".
// Returns null if it is not a valid 3 or 6 digit hex value.
const normalizeHex = (color: string): string | null => {
  const clean = color.replace('#', '').trim().toLowerCase();
  if (/^[0-9a-f]{6}$/.test(clean)) return clean;
  if (/^[0-9a-f]{3}$/.test(clean)) {
    return clean
      .split('')
      .map((c) => c + c)
      .join('');
  }
  return null;
};

export function ColorProvider({ children, initialColor }: ColorProviderProps) {
  // ✅ Use initialColor from URL (cleaned), or empty string
  const [currentColor, setCurrentColor] = useState<string>(
    initialColor ? normalizeHex(initialColor) ?? '' : ''
  );
  const [recentColors, setRecentColors] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);

  // Load recent colors from localStorage on mount
  useEffect(() => {
    try {
      const saved = localStorage.getItem('recentColors');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          const valid = parsed
            .map((c) => (typeof c === 'string' ? normalizeHex(c) : null))
            .filter((c): c is string => c !== null)
            .slice(0, MAX_RECENT);
          setRecentColors(valid);
        }
      }
    } catch (e) {
      console.error('Failed to read recent colors:', e);
    }
  }, []);

  // ✅ Sync with URL when initialColor changes
  useEffect(() => {
    const normalized = initialColor ? normalizeHex(initialColor) : null;
    if (normalized) {
      setCurrentColor((prev) => (prev === normalized ? prev : normalized));
    }
  }, [initialColor]);

  // Save recent colors to localStorage when updated
  // (skipped while the list is empty, so the first render can't wipe saved data)
  useEffect(() => {
    if (recentColors.length === 0) return;
    try {
      localStorage.setItem('recentColors', JSON.stringify(recentColors));
    } catch (e) {
      console.error('Failed to save recent colors:', e);
    }
  }, [recentColors]);

  const addRecentColor = (color: string) => {
    const normalized = normalizeHex(color);
    if (!normalized) return;

    setRecentColors((prev) => {
      // Remove duplicate if exists, add to beginning, keep the last 10
      const filtered = prev.filter((c) => c !== normalized);
      return [normalized, ...filtered].slice(0, MAX_RECENT);
    });
  };

  const setColor = (color: string) => {
    const normalized = normalizeHex(color);
    if (!normalized) {
      console.warn('Invalid color format:', color);
      return;
    }
    setCurrentColor(normalized);
    addRecentColor(normalized);
  };

  return (
    <ColorContext.Provider
      value={{
        currentColor,
        setColor,
        recentColors,
        addRecentColor,
        isLoading,
        setIsLoading,
      }}
    >
      {children}
    </ColorContext.Provider>
  );
}

export function useColor() {
  const context = useContext(ColorContext);
  if (context === undefined) {
    throw new Error('useColor must be used within a ColorProvider');
  }
  return context;
}
