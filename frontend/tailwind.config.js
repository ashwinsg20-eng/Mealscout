/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        brand: { DEFAULT: '#F97316', 50: '#FFF7ED', 100: '#FFEDD5', 200: '#FED7AA', 500: '#F97316', 600: '#EA580C', 700: '#C2410C' },
        charcoal: '#111827',
        offwhite: '#F8FAFC',
        save: { DEFAULT: '#16A34A', 50: '#F0FDF4', 100: '#DCFCE7', 700: '#15803D' },
        muted: '#64748B',
        // Smart Discovery design tokens (values live in index.css :root / .dark as CSS variables)
        ms: {
          sunset: 'var(--ms-sunset)',
          gold: 'var(--ms-gold)',
          peach: 'var(--ms-peach)',
          forest: 'var(--ms-forest)',
          'forest-deep': 'var(--ms-forest-deep)',
          'forest-2': 'var(--ms-forest-2)',
          lime: 'var(--ms-lime)',
          ivory: 'var(--ms-ivory)',
          ink: 'var(--ms-ink)',
          slate: 'var(--ms-slate)',
          accent: 'var(--ms-accent)',
          border: 'var(--ms-border)',
          card: 'var(--ms-card)',
          chip: 'var(--ms-chip)',
          'chip-border': 'var(--ms-chip-border)',
        },
      },
      fontFamily: { sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'] },
      boxShadow: { card: '0 1px 2px rgba(17,24,39,.06), 0 4px 16px rgba(17,24,39,.06)' },
    },
  },
  plugins: [],
};
