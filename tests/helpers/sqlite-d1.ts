/**
 * A real SQLite database with the D1 API, built from the project's own migrations.
 * Tests that use it run the app's actual SQL against the actual schema, so a broken
 * query or a missing column fails the test instead of slipping past a mock.
 */
import { readdirSync, readFileSync } from 'fs';
import path from 'path';
const { DatabaseSync } = require('node:sqlite') as typeof import('node:sqlite');
import type { D1Database } from '../../types/cloudflare';

const MIGRATIONS = path.join(__dirname, '../../scripts/db/migrations');

type Value = string | number | bigint | null | Uint8Array;

function toSqlValue(value: unknown): Value {
  if (value === undefined) return null;
  if (typeof value === 'boolean') return value ? 1 : 0;
  return value as Value;
}

export function createTestD1(): D1Database & { raw: InstanceType<typeof DatabaseSync> } {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON;');
  for (const file of readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()) {
    sqlite.exec(readFileSync(path.join(MIGRATIONS, file), 'utf8'));
  }

  const statement = (sql: string, params: Value[] = []) => ({
    bind: (...args: unknown[]) => statement(sql, args.map(toSqlValue)),
    async first<T>(column?: string): Promise<T | null> {
      const row = sqlite.prepare(sql).get(...params) as Record<string, unknown> | undefined;
      if (!row) return null;
      return (column ? row[column] : row) as T;
    },
    async all<T>() {
      const results = sqlite.prepare(sql).all(...params) as T[];
      return { results, success: true, meta: {} };
    },
    async run() {
      const info = sqlite.prepare(sql).run(...params);
      return { success: true, meta: { changes: Number(info.changes), last_row_id: Number(info.lastInsertRowid) } };
    },
    async raw() {
      return sqlite.prepare(sql).all(...params).map((row) => Object.values(row as object));
    },
  });

  const db = {
    raw: sqlite,
    prepare: (sql: string) => statement(sql),
    async batch(statements: Array<{ run: () => Promise<unknown> }>) {
      const out = [];
      for (const s of statements) out.push(await s.run());
      return out;
    },
    async exec(sql: string) {
      sqlite.exec(sql);
      return { count: 0, duration: 0 };
    },
  };
  return db as unknown as D1Database & { raw: InstanceType<typeof DatabaseSync> };
}
