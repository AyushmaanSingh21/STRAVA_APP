import type { Config } from "tailwindcss";

export default {
  darkMode: ["class"],
  content: ["./pages/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./app/**/*.{ts,tsx}", "./src/**/*.{ts,tsx}"],
  prefix: "",
  // hover: utilities only apply on devices that can really hover. On phones a
  // tap used to leave buttons/cards stuck in their hover state.
  future: { hoverOnlyWhenSupported: true },
  theme: {
    container: {
      center: true,
      padding: "2rem",
      screens: {
        "2xl": "1400px",
      },
    },
    extend: {
      // Strong custom curves (Emil Kowalski): the built-ins are too weak.
      // DEFAULT applies to every `transition*` utility without an explicit ease.
      transitionTimingFunction: {
        DEFAULT: "cubic-bezier(0.23, 1, 0.32, 1)",
        out: "cubic-bezier(0.23, 1, 0.32, 1)",
        "in-out": "cubic-bezier(0.77, 0, 0.175, 1)",
      },
      colors: {
        'navy-dark': 'hsl(var(--navy-dark))',
        'navy-base': 'hsl(var(--navy-base))',
        'purple-primary': 'hsl(var(--purple-primary))',
        'pink-primary': 'hsl(var(--pink-primary))',
        'blue-primary': 'hsl(var(--blue-primary))',
        'lime-accent': 'hsl(var(--lime-accent))',
        'cyan-accent': 'hsl(var(--cyan-accent))',
        'pink-accent': 'hsl(var(--pink-accent))',
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        black: "hsl(var(--black))",
        white: "hsl(var(--white))",
        lime: "hsl(var(--lime))",
        "hot-pink": "hsl(var(--hot-pink))",
        "electric-blue": "hsl(var(--electric-blue))",
        "strava-orange": "hsl(var(--strava-orange))",
        "intensity-red": "hsl(var(--intensity-red))",
        "achievement-gold": "hsl(var(--achievement-gold))",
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
      },
      fontFamily: {
        heading: "var(--font-heading)",
        body: "var(--font-body)",
        mono: "var(--font-mono)",
        bangers: ["Bangers", "cursive"],
        fredoka: ["Fredoka", "sans-serif"],
        grotesk: ["Anton", "sans-serif"],
        condiment: ["Condiment", "cursive"],
        ink: ["'ZCOOL XiaoWei'", "serif"],
        bruno: ["'Bruno Ace'", "sans-serif"],
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
      boxShadow: {
        brutal: "var(--shadow-hard)",
        "brutal-lg": "var(--shadow-hard-lg)",
        lime: "var(--shadow-colored-lime)",
        pink: "var(--shadow-colored-pink)",
        blue: "var(--shadow-colored-blue)",
      },
      keyframes: {
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: "0" },
        },
        "snap-in": {
          "0%": { opacity: "0", transform: "translateY(20px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        "spring-in": {
          "0%": { opacity: "0", transform: "scale(0.9)" },
          "50%": { transform: "scale(1.05)" },
          "100%": { opacity: "1", transform: "scale(1)" },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
        "snap-in": "snap-in 200ms cubic-bezier(0.4, 0, 0.2, 1)",
        "spring-in": "spring-in 300ms cubic-bezier(0.34, 1.56, 0.64, 1)",
      },
    },
  },
  plugins: [require("tailwindcss-animate")],
} satisfies Config;
