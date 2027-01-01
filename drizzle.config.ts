import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  schema: './server/schema.ts',
  out: './drizzle',
  dialect: 'sqlite',
  dbCredentials: {
    url: process.env.KATHAAKAAR_DB_PATH || './data/kathaakaar.sqlite',
  },
  strict: true,
  verbose: true,
});
