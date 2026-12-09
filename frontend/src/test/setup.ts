import '@testing-library/jest-dom/vitest';
import { configure } from '@testing-library/react';
import { vi } from 'vitest';

configure({ asyncUtilTimeout: 4000 });

vi.mock('y-monaco', () => ({
  MonacoBinding: class MockMonacoBinding {
    destroy() {}
  },
}));
