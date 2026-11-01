// Isolated Jest config for the offline discount sync unit.
//
// Runs exact test files only. No dotenv setup, no TypeORM bootstrap, no database,
// no network. Jest cache lives inside the project so scratch stays local.
const path = require('node:path');

const projectRoot = __dirname;

module.exports = {
  rootDir: projectRoot,
  testEnvironment: 'node',
  moduleFileExtensions: ['js', 'json', 'ts'],
  testMatch: [
    '**/src/modules/sync/domain/__tests__/sync-discount.guards.spec.ts',
    '**/src/modules/sync/domain/__tests__/sync-payload.guards.spec.ts',
    '**/src/modules/sync/application/handlers/__tests__/sale-sync.discount.spec.ts',
    '**/src/modules/sync/application/handlers/__tests__/sale-sync.handler.spec.ts',
  ],
  transform: {
    '^.+\\.ts$': ['ts-jest', { tsconfig: path.join(projectRoot, 'tsconfig.json') }],
  },
  cacheDirectory: path.join(projectRoot, '.tmp-offline-discount', 'jest-cache'),
};
