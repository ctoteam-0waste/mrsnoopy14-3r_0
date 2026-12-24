import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    env: {
      NODE_ENV: 'test',
      KARMAVERSE_MODE: 'mock',
      RAZORPAY_MODE: 'mock',
      MOCK_START_BALANCE_KC: '2450',
      STORAGE_MODE: 'local',
      UPLOAD_DIR: 'node_modules/.cache/test-uploads',
      CORS_ORIGINS: 'http://localhost:3000',
    },
    hookTimeout: 300_000,
    testTimeout: 60_000,
    fileParallelism: false,
  },
});
