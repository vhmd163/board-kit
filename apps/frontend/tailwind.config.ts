import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./app/**/*.{ts,tsx}', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#101623',
        lagoon: '#155e75',
        ember: '#b45309',
        cloud: '#f8fafc'
      },
      boxShadow: {
        panel: '0 18px 40px rgba(16, 22, 35, 0.15)'
      }
    }
  },
  plugins: []
};

export default config;
