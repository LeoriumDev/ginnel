type Fault = "none" | "fails" | "hangs" | "saves, then fails";

/** Wraps a database so that calls whose SQL matches go wrong in a chosen way. */
export function withFault(db: D1Database, fault: Fault, matches: RegExp = /./): D1Database {
  const broken = async <T>(sql: string, work: () => Promise<T>): Promise<T> => {
    if (!matches.test(sql) || fault === "none") return work();
    if (fault === "hangs") return new Promise<T>(() => {});
    if (fault === "saves, then fails") await work();
    throw new Error("D1_ERROR: Network connection lost.");
  };
  const originals = new WeakMap<D1PreparedStatement, { statement: D1PreparedStatement; sql: string }>();
  const wrap = (statement: D1PreparedStatement, sql: string): D1PreparedStatement => {
    const wrapped = {
      bind: (...values: unknown[]) => wrap(statement.bind(...values), sql),
      first: () => broken(sql, () => statement.first()),
      all: () => broken(sql, () => statement.all()),
      run: () => broken(sql, () => statement.run()),
    } as unknown as D1PreparedStatement;
    originals.set(wrapped, { statement, sql });
    return wrapped;
  };
  return {
    prepare: (sql: string) => wrap(db.prepare(sql), sql),
    batch: (statements: D1PreparedStatement[]) => {
      const parts = statements.map((statement) => originals.get(statement)!);
      return broken(parts.map((part) => part.sql).join("\n"), () => db.batch(parts.map((part) => part.statement)));
    },
  } as unknown as D1Database;
}
