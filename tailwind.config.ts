import type { Config } from "tailwindcss";
import { tokens } from "./src/styles/tokens";

/** M3 type scale → Tailwind fontSize tuples, derived from the generated tokens. */
const typeScale = (scale: { fontSize: string; lineHeight: string; letterSpacing: string; fontWeight: string }) =>
  [
    scale.fontSize,
    { lineHeight: scale.lineHeight, letterSpacing: scale.letterSpacing, fontWeight: scale.fontWeight },
  ] as const;

export default {
  darkMode: ["class"],
  content: ["./pages/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./app/**/*.{ts,tsx}", "./src/**/*.{ts,tsx}"],
  prefix: "",
  theme: {
    container: {
      center: true,
      padding: "2rem",
      screens: {
        "2xl": "1400px",
      },
    },
    extend: {
      fontFamily: {
        sans: ["Inter", "system-ui", "-apple-system", '"Segoe UI"', "Roboto", "sans-serif"],
      },
      /* Flow-sync tokens (additive) — spacing on the 4-pt scale, keyed fs-<px>. */
      spacing: Object.fromEntries(Object.entries(tokens.spacing).map(([px, value]) => [`fs-${px}`, value])),
      fontSize: {
        "display-lg": typeScale(tokens.typography.display.large),
        "display-md": typeScale(tokens.typography.display.medium),
        "display-sm": typeScale(tokens.typography.display.small),
        "headline-lg": typeScale(tokens.typography.headline.large),
        "headline-md": typeScale(tokens.typography.headline.medium),
        "headline-sm": typeScale(tokens.typography.headline.small),
        "title-lg": typeScale(tokens.typography.title.large),
        "title-md": typeScale(tokens.typography.title.medium),
        "title-sm": typeScale(tokens.typography.title.small),
        "body-lg": typeScale(tokens.typography.body.large),
        "body-md": typeScale(tokens.typography.body.medium),
        "body-sm": typeScale(tokens.typography.body.small),
        "label-lg": typeScale(tokens.typography.label.large),
        "label-md": typeScale(tokens.typography.label.medium),
        "label-sm": typeScale(tokens.typography.label.small),
      },
      boxShadow: {
        "elevation-0": tokens.elevation.level0,
        "elevation-1": tokens.elevation.level1,
        "elevation-2": tokens.elevation.level2,
        "elevation-3": tokens.elevation.level3,
        "elevation-4": tokens.elevation.level4,
        "elevation-5": tokens.elevation.level5,
      },
      transitionDuration: {
        micro: tokens.motion.duration.micro,
        short: tokens.motion.duration.short,
        medium: tokens.motion.duration.medium,
        standard: tokens.motion.duration.standard,
      },
      transitionTimingFunction: {
        "fs-standard": tokens.motion.easing.standard,
        "fs-emphasized": tokens.motion.easing.emphasized,
        "fs-spring-gentle": tokens.motion.easing.springGentle,
        "fs-spring-snappy": tokens.motion.easing.springSnappy,
      },
      colors: {
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        sidebar: {
          DEFAULT: "hsl(var(--sidebar-background))",
          foreground: "hsl(var(--sidebar-foreground))",
          primary: "hsl(var(--sidebar-primary))",
          "primary-foreground": "hsl(var(--sidebar-primary-foreground))",
          accent: "hsl(var(--sidebar-accent))",
          "accent-foreground": "hsl(var(--sidebar-accent-foreground))",
          border: "hsl(var(--sidebar-border))",
          ring: "hsl(var(--sidebar-ring))",
        },
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
        /* M3 shape scale (additive, from tokens) */
        "fs-none": tokens.shape.none,
        "fs-xs": tokens.shape.extraSmall,
        "fs-sm": tokens.shape.small,
        "fs-md": tokens.shape.medium,
        "fs-lg": tokens.shape.large,
        "fs-xl": tokens.shape.extraLarge,
        "fs-full": tokens.shape.full,
      },
      keyframes: {
        "accordion-down": {
          from: {
            height: "0",
          },
          to: {
            height: "var(--radix-accordion-content-height)",
          },
        },
        "accordion-up": {
          from: {
            height: "var(--radix-accordion-content-height)",
          },
          to: {
            height: "0",
          },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
      },
    },
  },
  plugins: [require("tailwindcss-animate")],
} satisfies Config;
