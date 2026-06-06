import { neon } from '@neondatabase/serverless';

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL not set in .env.local');
}

// Single reusable neon() connection — safe to call at module load in Next.js API routes
export const sql = neon(process.env.DATABASE_URL);
