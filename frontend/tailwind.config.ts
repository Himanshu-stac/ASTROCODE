import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        canvas: '#0B0F19',
        surface: '#111827',
        panel: '#151D2B',
        border: {
          subtle: '#1F2937',
          strong: '#374151',
        },
        accent: {
          primary: '#6366F1',
          primaryHover: '#4F46E5',
          secondary: '#06B6D4',
        },
        status: {
          success: '#10B981',
          error: '#EF4444',
          warning: '#F59E0B',
        },
        content: {
          primary: '#F9FAFB',
          secondary: '#9CA3AF',
          muted: '#6B7280',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
        mono: ['JetBrains Mono', 'Fira Code', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      borderRadius: {
        panel: '8px',
      },
      boxShadow: {
        panel: '0 1px 2px 0 rgba(0, 0, 0, 0.35)',
        modal: '0 16px 40px -12px rgba(0, 0, 0, 0.65)',
      },
    },
  },
  plugins: [],
};

export default config;
