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
    testPathIgnorePatterns: ['<rootDir>/tests/e2e/'],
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
  // A floor set just under today's real numbers across every file. Raise it when real
  // tests are added; don't add tests just to reach it.
  coverageThreshold: {
    global: {
      branches: 73,
      functions: 66,
      lines: 57,
      statements: 57,
    },
  },
  clearMocks: true,
};

module.exports = createJestConfig(customConfig);
