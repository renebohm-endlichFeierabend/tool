import type { Config } from 'tailwindcss';
import { markeAusUmgebung } from './marke.config';

// Farben und Schriften kommen aus der beim Bauen gewählten Marke (marke.config.ts, MARKE=lfsm|ef).
const m = markeAusUmgebung();

export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: m.farben,
      fontFamily: { display: m.schriften.display, sans: m.schriften.sans, mono: m.schriften.mono },
    },
  },
  plugins: [],
} satisfies Config;
