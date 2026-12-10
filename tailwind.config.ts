import type { Config } from "tailwindcss";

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
        sans: ["Inter", "system-ui", "-apple-system", "Segoe UI", "sans-serif"],
        display: ["Space Grotesk", "Inter", "system-ui", "sans-serif"],
        mono: ["'JetBrains Mono'", "ui-monospace", "monospace"],
      },
      fontSize: {
        "display-hero": ["36px", { lineHeight: "44px", letterSpacing: "-0.02em", fontWeight: "700" }],
        "page-title": ["28px", { lineHeight: "36px", letterSpacing: "-0.02em", fontWeight: "700" }],
        "card-title": ["16px", { lineHeight: "24px", letterSpacing: "-0.01em", fontWeight: "600" }],
        kpi: ["32px", { lineHeight: "40px", letterSpacing: "-0.03em", fontWeight: "700" }],
        "table-body": ["13px", { lineHeight: "18px", letterSpacing: "-0.005em", fontWeight: "500" }],
        "table-header": ["11px", { lineHeight: "16px", letterSpacing: "0.06em", fontWeight: "600" }],
        badge: ["12px", { lineHeight: "16px", letterSpacing: "0.01em", fontWeight: "600" }],
        codex: ["12px", { lineHeight: "16px", fontWeight: "500" }],
      },
      colors: {
        canvas: "var(--canvas, #F5F4EF)",
        ink: {
          DEFAULT: "#111013",
          soft: "#2A282E",
        },
        gold: {
          DEFAULT: "#F0BC00",
          bright: "#FEEA59",
          deep: "#B87500",
          tint: "#FFF4D6",
        },
        "signature-gold": "#F0BC00",
        neutralx: {
          secondary: "#6B6A70",
          muted: "#6E6E72",
        },
        hairline: "var(--hairline, #E7E6E1)",
        hover: "var(--hover, #F0EFEA)",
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
        success: {
          DEFAULT: "hsl(var(--success))",
          tint: "#E6F6EC",
          foreground: "hsl(var(--success-foreground))",
        },
        warning: {
          DEFAULT: "hsl(var(--warning))",
          tint: "#FFF4D6",
          foreground: "hsl(var(--warning-foreground))",
        },
        danger: {
          DEFAULT: "#D93D3D",
          tint: "#FDECEC",
        },
        info: {
          DEFAULT: "#111013",
          tint: "#F0EFEA",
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
        chart: {
          "1": "hsl(var(--chart-1))",
          "2": "hsl(var(--chart-2))",
          "3": "hsl(var(--chart-3))",
          "4": "hsl(var(--chart-4))",
          "5": "hsl(var(--chart-5))",
        },
        brand: {
          green: "hsl(var(--brand-green))",
          blue: "hsl(var(--brand-blue))",
          orange: "hsl(var(--brand-orange))",
          purple: "hsl(var(--brand-purple))",
          yellow: "hsl(var(--brand-yellow))",
        },
        highlight: {
          DEFAULT: "hsl(var(--highlight))",
          foreground: "hsl(var(--highlight-foreground))",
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
        card: "20px",
        panel: "16px",
        field: "12px",
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
        xl: "var(--radius-xl)",
      },
      boxShadow: {
        level1: "0 1px 2px rgba(17, 16, 19, 0.04)",
        level2: "0 4px 16px -2px rgba(17, 16, 19, 0.08)",
        level3: "0 12px 32px -8px rgba(17, 16, 19, 0.18)",
        focus: "0 0 0 3px rgba(240, 188, 0, 0.30)",
        sm: "var(--shadow-sm)",
        md: "var(--shadow-md)",
        lg: "var(--shadow-lg)",
        glow: "var(--shadow-glow)",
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
        "fade-up": {
          "0%": { opacity: "0", transform: "translateY(6px)" },
          "100%": { opacity: "1", transform: "none" },
        },
        "slide-in": {
          "0%": { opacity: "0", transform: "translateX(-6px)" },
          "100%": { opacity: "1", transform: "none" },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
        "fade-up": "fade-up .35s cubic-bezier(.22,1,.36,1) both",
        "slide-in": "slide-in .25s ease-out both",
      },
    },
  },
  plugins: [require("tailwindcss-animate")],
} satisfies Config;
