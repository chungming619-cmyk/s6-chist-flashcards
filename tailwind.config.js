/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        // 只使用系統內建中文字體，不載入任何外部字體（Google Fonts 等）
        sans: [
          '"PingFang HK"',
          '"PingFang TC"',
          '"Microsoft JhengHei"',
          '"Noto Sans TC"',
          '"Noto Sans CJK TC"',
          '"Heiti TC"',
          'system-ui',
          'sans-serif',
        ],
      },
      colors: {
        paper: {
          DEFAULT: '#f6f3ec',
          card: '#fffdf8',
          line: '#e6dfd0',
        },
        ink: {
          50: '#f2f5f7',
          100: '#e1e8ed',
          200: '#c3d0da',
          300: '#9bb0c0',
          400: '#6f8ba1',
          500: '#4f6d85',
          600: '#3d566c',
          700: '#2f4558',
          800: '#243546',
          900: '#1a2735',
        },
        bronze: {
          50: '#faf4ec',
          100: '#f1e3cf',
          500: '#a06a35',
          600: '#8a5a2b',
          700: '#6f4822',
        },
      },
      boxShadow: {
        card: '0 1px 2px rgba(26,39,53,0.06), 0 4px 16px rgba(26,39,53,0.06)',
      },
      keyframes: {
        reveal: {
          '0%': { opacity: '0', transform: 'translateY(6px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        pop: {
          '0%': { opacity: '0', transform: 'scale(0.97)' },
          '100%': { opacity: '1', transform: 'scale(1)' },
        },
      },
      animation: {
        reveal: 'reveal 0.25s ease-out',
        pop: 'pop 0.18s ease-out',
      },
    },
  },
  plugins: [],
};
