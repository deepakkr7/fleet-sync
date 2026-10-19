import { Pool } from 'pg';
import { readFile, readdir } from 'node:fs/promises';
async function migrate() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const client = await pool.connect();
  try {
    // Serialize migrations across API processes, including initial schema creation.
    await client.query('SELECT pg_advisory_lock(72619403)');
    await client.query(await readFile('apps/api/src/schema.sql', 'utf8'));
    await client.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
    const directory = 'apps/api/src/migrations';
    for (const name of (await readdir(directory)).filter(file => /^\d+_.*\.sql$/.test(file)).sort()) {
      if ((await client.query('SELECT name FROM schema_migrations WHERE name=$1', [name])).rowCount) continue;
      try {
        await client.query('BEGIN');
        await client.query(await readFile(`${directory}/${name}`, 'utf8'));
        await client.query('INSERT INTO schema_migrations(name) VALUES($1)', [name]);
        await client.query('COMMIT');
        console.log(`Applied ${name}`);
      } catch (error) { await client.query('ROLLBACK'); throw error; }
    }
  }
  finally { client.release(); await pool.end(); }
}
migrate().catch(error => { console.error(error); process.exitCode = 1; });
