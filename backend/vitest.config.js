const fs = require('fs');
const os = require('os');
const path = require('path');
const { defineConfig } = require('vitest/config');

module.exports = defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['src/**/*.test.js'],
    // Always test against a throwaway SQLite database, whatever the machine's environment says.
    env: {
      FIXMYDB_DATA_PATH: fs.mkdtempSync(path.join(os.tmpdir(), 'fixmydb-test-')),
      DATABASE_URL: '',
      SUPABASE_URL: '',
      SUPABASE_SERVICE_KEY: '',
      SUPABASE_ANON_KEY: '',
    },

    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov'],
      include: ['src/**/*.js'],
      exclude: ['src/**/*.test.js', 'src/index.js'],
    },
  },
});
