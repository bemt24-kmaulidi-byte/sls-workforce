import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#eef5fc',
          100: '#d9e8f7',
          200: '#b5d1ef',
          300: '#85b3e3',
          400: '#5290d4',
          500: '#2f72bf',
          600: '#1f5a9f',
          700: '#1a4a82',
          800: '#173d69',
          900: '#12304f',
          950: '#0b1e33',
        },
        sls: {
          50: '#fdf4fd', 100: '#fae8fa', 200: '#f4cdf4', 300: '#e9a3e9', 400: '#d86ad8',
          500: '#bb35bb', 600: '#990099', 700: '#7d007d', 800: '#660066', 900: '#4a004a',
        },
      },
    },
  },
  plugins: [],
};
export default config;
