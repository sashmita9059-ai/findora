/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: {
          DEFAULT: '#101B35',
          50: '#F1F4FA',
          100: '#DCE3F3',
          700: '#1D2D52',
          800: '#162342',
          900: '#101B35',
          950: '#0A1124',
        },
        electric: {
          DEFAULT: '#4263EB',
          50: '#EEF0FF',
          100: '#DCE1FF',
          200: '#BFC8FF',
          500: '#4263EB',
          600: '#3551D1',
          700: '#2A41B0',
        },
        lavender: '#EEF0FF',
        surface: '#F7F8FC',
        success: '#20B486',
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
      boxShadow: {
        card: '0 1px 3px rgba(16, 27, 53, 0.06), 0 6px 20px rgba(16, 27, 53, 0.04)',
        elevated: '0 8px 30px rgba(16, 27, 53, 0.08)',
      },
    },
  },
  plugins: [],
};
