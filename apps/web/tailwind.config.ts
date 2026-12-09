import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: 'class',
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#eef3fb',
          100: '#d8e3f6',
          500: '#10347a',
          600: '#0b2a6b',
          700: '#071d49',
          navy: '#0b2a6b',
          navyDark: '#071d49',
          gold: '#d4af37',
          goldLight: '#f2c94c',
          goldDark: '#b8860b',
        },
      },
    },
  },
  plugins: [],
};

export default config;
