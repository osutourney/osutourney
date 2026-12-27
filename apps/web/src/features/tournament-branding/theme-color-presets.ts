export type ThemeColorPalette = {
  primary: string
  accent: string
  secondary: string
  background: string
  text: string
  surface: string
  muted: string
  border: string
  link: string
}

export type ThemeColorPreset = {
  id: string
  colors: ThemeColorPalette
  fontFamily?: string
}

/** Hex shades aligned with Tailwind default palette (500/600/900/950/50). */
function fromTailwind(
  primary500: string,
  accent600: string,
  secondary900: string,
  background950: string,
  text50: string,
): ThemeColorPalette {
  return {
    primary: primary500.toUpperCase(),
    accent: accent600.toUpperCase(),
    secondary: secondary900.toUpperCase(),
    background: background950.toUpperCase(),
    text: text50.toUpperCase(),
    surface: secondary900.toUpperCase(),
    muted: accent600.toUpperCase(),
    border: secondary900.toUpperCase(),
    link: accent600.toUpperCase(),
  }
}

/**
 * Importable theme color presets for portal customization.
 * Ported from the archived manager catalog, plus classic/light shortcuts.
 */
export const THEME_PRESETS = [
  {
    id: "classic",
    fontFamily: "Nunito Sans, sans-serif",
    colors: {
      primary: "#22C55E",
      accent: "#16A34A",
      secondary: "#14532D",
      background: "#0B0F14",
      text: "#F8FAFC",
      surface: "#151B23",
      muted: "#94A3B8",
      border: "#273244",
      link: "#4ADE80",
    },
  },
  {
    id: "light",
    fontFamily: "Source Sans 3, sans-serif",
    colors: {
      primary: "#2563EB",
      accent: "#1D4ED8",
      secondary: "#DBEAFE",
      background: "#F8FAFC",
      text: "#0F172A",
      surface: "#FFFFFF",
      muted: "#64748B",
      border: "#CBD5E1",
      link: "#2563EB",
    },
  },
  {
    id: "osu",
    fontFamily: "Torus, Nunito Sans, sans-serif",
    colors: {
      primary: "#FF66AA",
      accent: "#E85D9A",
      secondary: "#2A2A32",
      background: "#16161C",
      text: "#F5F5F7",
      surface: "#1E1E26",
      muted: "#A1A1AA",
      border: "#3F3F46",
      link: "#E85D9A",
    },
  },
  {
    id: "pink-ink",
    colors: {
      primary: "#FF66AA",
      accent: "#E85D9A",
      secondary: "#2A2A32",
      background: "#16161C",
      text: "#F5F5F7",
      surface: "#1E1E26",
      muted: "#A1A1AA",
      border: "#3F3F46",
      link: "#E85D9A",
    },
  },
  {
    id: "ocean",
    colors: fromTailwind("#0EA5E9", "#0284C7", "#0C4A6E", "#082F49", "#F0F9FF"),
  },
  {
    id: "forest",
    colors: fromTailwind("#10B981", "#059669", "#064E3B", "#022C22", "#ECFDF5"),
  },
  {
    id: "sunset",
    colors: fromTailwind("#F97316", "#EA580C", "#7C2D12", "#431407", "#FFF7ED"),
  },
  {
    id: "slate",
    colors: fromTailwind("#94A3B8", "#64748B", "#1E293B", "#020617", "#F8FAFC"),
  },
  {
    id: "crimson",
    colors: fromTailwind("#EF4444", "#DC2626", "#7F1D1D", "#450A0A", "#FEF2F2"),
  },
  {
    id: "rose",
    colors: fromTailwind("#F43F5E", "#E11D48", "#881337", "#4C0519", "#FFF1F2"),
  },
  {
    id: "violet",
    colors: fromTailwind("#8B5CF6", "#7C3AED", "#4C1D95", "#2E1065", "#F5F3FF"),
  },
  {
    id: "indigo",
    colors: fromTailwind("#6366F1", "#4F46E5", "#312E81", "#1E1B4B", "#EEF2FF"),
  },
  {
    id: "cyan",
    colors: fromTailwind("#06B6D4", "#0891B2", "#164E63", "#083344", "#ECFEFF"),
  },
  {
    id: "teal",
    colors: fromTailwind("#14B8A6", "#0D9488", "#134E4A", "#042F2E", "#F0FDFA"),
  },
  {
    id: "lime",
    colors: fromTailwind("#84CC16", "#65A30D", "#3F6212", "#1A2E05", "#F7FEE7"),
  },
  {
    id: "amber",
    colors: fromTailwind("#F59E0B", "#D97706", "#78350F", "#451A03", "#FFFBEB"),
  },
  {
    id: "fuchsia",
    colors: fromTailwind("#D946EF", "#C026D3", "#701A75", "#4A044E", "#FDF4FF"),
  },
  {
    id: "sky",
    colors: fromTailwind("#38BDF8", "#0EA5E9", "#0C4A6E", "#082F49", "#F0F9FF"),
  },
  {
    id: "emerald",
    colors: fromTailwind("#34D399", "#10B981", "#064E3B", "#022C22", "#ECFDF5"),
  },
  {
    id: "aurora",
    colors: {
      primary: "#10B981",
      accent: "#F59E0B",
      secondary: "#064E3B",
      background: "#041510",
      text: "#ECFDF5",
      surface: "#0B2A22",
      muted: "#6EE7B7",
      border: "#115E4B",
      link: "#34D399",
    },
  },
  {
    id: "vapor",
    colors: {
      primary: "#E879F9",
      accent: "#22D3EE",
      secondary: "#4C1D95",
      background: "#1E1035",
      text: "#FAE8FF",
      surface: "#2E1065",
      muted: "#C4B5FD",
      border: "#7E22CE",
      link: "#67E8F9",
    },
  },
  {
    id: "nord",
    colors: {
      primary: "#88C0D0",
      accent: "#81A1C1",
      secondary: "#3B4252",
      background: "#2E3440",
      text: "#ECEFF4",
      surface: "#3B4252",
      muted: "#D8DEE9",
      border: "#4C566A",
      link: "#8FBCBB",
    },
  },
  {
    id: "peach",
    colors: {
      primary: "#FDA4AF",
      accent: "#FDBA74",
      secondary: "#FFE4E6",
      background: "#FFF1F2",
      text: "#4C0519",
      surface: "#FFFFFF",
      muted: "#9F1239",
      border: "#FECDD3",
      link: "#E11D48",
    },
  },
] as const satisfies readonly ThemeColorPreset[]

export type ThemeColorPresetId = (typeof THEME_PRESETS)[number]["id"]
