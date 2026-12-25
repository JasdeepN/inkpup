const nextJest = require('next/jest.js');

const createJestConfig = nextJest({
  // Provide the path to the Next.js app so next/jest can load next.config.js,
  // environment variables, and the SWC transformer automatically
  dir: './',
});

const customConfig = {
  testEnvironment: 'jsdom',
  setupFiles: ['<rootDir>/jest.env.setup.ts'],
  setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
  testPathIgnorePatterns: ['<rootDir>/tests/e2e/', '<rootDir>/tests/e2e-live/'],
  testMatch: ['<rootDir>/**/*.(test|spec).{js,jsx,ts,tsx,mjs,cjs,mts,cts}'],
  moduleNameMapper: { '^@/(.*)$': '<rootDir>/$1' },
  moduleFileExtensions: ['ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs', 'mts', 'cts', 'json', 'node'],
  transformIgnorePatterns: ['/node_modules/(?!(why-is-node-running)/)'],
  collectCoverage: true,
  // Count every source file, not only the ones a test happens to load, so untested
  // code shows up in the numbers instead of being invisible.
  collectCoverageFrom: [
    '{app,components,lib}/**/*.{ts,tsx}',
    'middleware.ts',
    '!**/*.test.{ts,tsx}',
    '!**/__tests__/**',
    '!**/*.d.ts',
  ],
  coverageDirectory: '<rootDir>/coverage',
  coverageProvider: 'v8',
  // A floor a few points under today's real numbers across every file (about 58% of
  // lines, 73-75% of branches; the branch figure moves by a point between Node versions).
  // Raise it when real tests are added; don't add tests just to reach it.
  coverageThreshold: {
    global: {
      branches: 70,
      functions: 64,
      lines: 55,
      statements: 55,
    },
  },
  clearMocks: true,
};

module.exports = createJestConfig(customConfig);
