export class Db {
  constructor(private readonly d1: D1Database) {}

  async first<T = Record<string, unknown>>(
    sql: string,
    params: unknown[] = [],
  ): Promise<T | null> {
    const stmt = this.d1.prepare(sql).bind(...params);
    const res = await stmt.first<T>();
    return res ?? null;
  }

  async all<T = Record<string, unknown>>(
    sql: string,
    params: unknown[] = [],
  ): Promise<T[]> {
    const stmt = this.d1.prepare(sql).bind(...params);
    const res = await stmt.all<T>();
    return res.results ?? [];
  }

  async run(sql: string, params: unknown[] = []): Promise<D1Result> {
    const stmt = this.d1.prepare(sql).bind(...params);
    return stmt.run();
  }

  async batch(statements: { sql: string; params?: unknown[] }[]): Promise<D1Result[]> {
    if (statements.length === 0) return [];
    const prepared = statements.map((s) =>
      this.d1.prepare(s.sql).bind(...(s.params ?? [])),
    );
    return this.d1.batch(prepared);
  }
}
