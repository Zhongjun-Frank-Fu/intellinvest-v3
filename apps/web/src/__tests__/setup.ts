import '@testing-library/jest-dom';

// Mock import.meta.env for Astro/Vite environment
Object.defineProperty(import.meta, 'env', {
  value: {
    PUBLIC_API_URL: 'http://localhost:3001',
    MODE: 'test',
    DEV: true,
    PROD: false,
    SSR: false,
  },
  writable: true,
});

// Mock Element.scrollTo for jsdom (not implemented in jsdom)
Element.prototype.scrollTo = function () {};

