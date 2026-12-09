/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        vault: {
          950: '#070B14',
          900: '#0B1220',
          800: '#111A2E',
          700: '#1D2942',
          accent: '#10B981',
        },
      },
    },
  },
  plugins: [],
};
