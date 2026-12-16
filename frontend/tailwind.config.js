/** @type {import('tailwindcss').Config} */
// Palette: ivory/cream paper, forest and fresh green, one orange accent. The gray and slate scales are warm
// on purpose, so every neutral in the app sits on the same paper tone; their dark end is a deep forest.
const warm = { 50: '#FAF8F2', 100: '#F3EFE5', 200: '#E6E0D2', 300: '#D6D0C0', 400: '#9C978A', 500: '#68645A', 600: '#55534A', 700: '#3D3C35', 800: '#1D2E25', 900: '#14221B', 950: '#0E1813' };
const green = { 50: '#F2F6EF', 100: '#E6EDDF', 200: '#D5E0CE', 300: '#BFD4BC', 400: '#7DB08A', 500: '#3C9A63', 600: '#287A4D', 700: '#1F6B41', 800: '#163D2B', 900: '#0F2E20', 950: '#0C2419' };

export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        gray: warm,
        slate: warm,
        violet: green,
        emerald: green,
        green,
        // White text is too faint on #FF641E, so the orange is always paired with ink (see .btn-primary).
        brand: { DEFAULT: '#FF641E', 50: '#FFF1E8', 100: '#FFE3D3', 200: '#FFCBB0', 500: '#FF641E', 600: '#D9480F', 700: '#B93D06' },
        charcoal: '#191919',
        offwhite: '#FAF8F2',
        cream: '#F5F1E8',
        ivory: '#FAF8F2',
        forest: { DEFAULT: '#163D2B', deep: '#0F2E20' },
        leaf: '#287A4D',
        sage: '#DCE7D5',
        save: { DEFAULT: '#287A4D', 50: '#F2F6EF', 100: '#E6EDDF', 700: '#1F6B41' },
        muted: '#68645A',
        // Tokens that change with the theme (values live in index.css :root / .dark)
        ms: {
          sunset: 'var(--ms-sunset)',
          gold: 'var(--ms-gold)',
          peach: 'var(--ms-peach)',
          forest: 'var(--ms-forest)',
          'forest-deep': 'var(--ms-forest-deep)',
          'forest-2': 'var(--ms-forest-2)',
          lime: 'var(--ms-lime)',
          ivory: 'var(--ms-ivory)',
          paper: 'var(--ms-paper)',
          ink: 'var(--ms-ink)',
          slate: 'var(--ms-slate)',
          accent: 'var(--ms-accent)',
          border: 'var(--ms-border)',
          card: 'var(--ms-card)',
          chip: 'var(--ms-chip)',
          'chip-border': 'var(--ms-chip-border)',
        },
      },
      fontFamily: {
        sans: ['"Figtree Variable"', 'Figtree', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
        display: ['Gloock', 'Georgia', '"Times New Roman"', '"Figtree Variable"', 'serif'],
        poster: ['Anton', 'Impact', '"Arial Narrow"', 'sans-serif'],
      },
      boxShadow: {
        card: '0 1px 2px rgba(40,34,20,.04), 0 12px 32px -18px rgba(40,34,20,.22)',
        lift: '0 24px 48px -24px rgba(40,34,20,.35)',
      },
    },
  },
  plugins: [],
};
