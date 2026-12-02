import '@testing-library/jest-dom';
import { vi } from 'vitest';

vi.mock('y-monaco', () => ({
  MonacoBinding: class MockMonacoBinding {
    destroy() {}
  },
}));
