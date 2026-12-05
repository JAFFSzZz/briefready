/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        canvas: 'rgb(var(--bg-canvas) / <alpha-value>)',
        surface: 'rgb(var(--bg-surface) / <alpha-value>)',
        panel: 'rgb(var(--bg-card) / <alpha-value>)',
        elevated: 'rgb(var(--bg-elevated) / <alpha-value>)',
        edge: 'rgb(var(--border-color) / <alpha-value>)',
        ink: 'rgb(var(--text-primary) / <alpha-value>)',
        muted: 'rgb(var(--text-secondary) / <alpha-value>)',
        brand: {
          50: '#fff1f3',
          100: '#ffe0e5',
          200: '#ffc7d0',
          300: '#ff96a5',
          400: '#FF5266',
          500: '#F21D36',
          600: '#F21D36',
          700: '#D4122B',
          800: '#A90D22',
          900: '#880F20',
          950: '#4A040E',
        },
        ok: '#25D98A',
        warn: '#F4B544',
      },
      fontFamily: {
        sans: ['"Geist"', 'ui-sans-serif', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'sans-serif'],
        display: ['"Geist"', 'ui-sans-serif', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"Geist Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      boxShadow: {
        card: '0 1px 0 0 rgba(255,255,255,0.03) inset, 0 12px 32px -12px rgba(0,0,0,0.55)',
        'card-hover': '0 1px 0 0 rgba(255,255,255,0.06) inset, 0 16px 40px -12px rgba(0,0,0,0.75)',
        'red-glow': '0 0 0 1px rgba(242,29,54,0.45), 0 8px 24px -6px rgba(242,29,54,0.45)',
        'red-soft': '0 0 28px -8px rgba(242,29,54,0.35)',
      },
      keyframes: {
        'fade-up': {
          '0%': { opacity: '0', transform: 'translateY(8px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        'highlight-flash': {
          '0%': { boxShadow: '0 0 0 0 rgba(242, 29, 54, 0.75)' },
          '50%': { boxShadow: '0 0 0 6px rgba(242, 29, 54, 0.25)' },
          '100%': { boxShadow: '0 0 0 0 rgba(242, 29, 54, 0)' },
        },
        shimmer: {
          '0%': { backgroundPosition: '-200% 0' },
          '100%': { backgroundPosition: '200% 0' },
        },
      },
      animation: {
        'fade-up': 'fade-up 0.28s cubic-bezier(0.16, 1, 0.3, 1) both',
        'highlight-flash': 'highlight-flash 0.9s ease-out 2',
        shimmer: 'shimmer 1.8s linear infinite',
      },
    },
  },
  plugins: [],
};
