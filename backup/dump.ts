/** What a dump needs of a database: node-postgres, or the tests' in-memory one. */
type Database = {
  query: <Row>(sql: string) => Promise<{ rows: Row[] }>;
};

type Table = { name: string; columns: string; values: string };

const ROWS_PER_INSERT = 500;

// Read from the database, not from the app's schema, so a table added later is
// backed up without deploying this again.
const TABLES = `
  select
    format('%I.%I', n.nspname, c.relname) as name,
    string_agg(quote_ident(a.attname), ', ' order by a.attnum) as columns,
    string_agg(format('quote_nullable(%I)', a.attname), ', ' order by a.attnum) as values
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  join pg_attribute a on a.attrelid = c.oid
  where n.nspname = 'public' and c.relkind = 'r'
    and a.attnum > 0 and not a.attisdropped and a.attgenerated = ''
  group by n.nspname, c.relname
  order by c.relname`;

/**
 * Everything in the app's tables, as SQL that `psql` can run. It has no table
 * definitions: those are the migrations in `drizzle/`. Restoring replaces what's
 * in the tables, in one transaction, so a file that's cut short changes nothing.
 */
export async function* dump(db: Database): AsyncGenerator<string> {
  // One snapshot, so what's saved meanwhile can't leave a row without its parent.
  await db.query("begin isolation level repeatable read read only");
  // Fail if a row-level policy hides rows, rather than leave them out.
  await db.query("set local row_security = off");
  const { rows: tables } = await db.query<Table>(TABLES);
  if (!tables.length) throw new Error("The database has no tables to back up.");

  yield "begin;\n";
  yield "set local client_encoding = 'UTF8';\n";
  // Tables refer to each other. This turns those checks off while they fill up.
  yield "set local session_replication_role = replica;\n";
  yield `truncate ${tables.map((table) => table.name).join(", ")};\n`;
  for (const table of tables) yield* inserts(db, table);
  yield "commit;\n";

  await db.query("commit");
}

/** A table's rows, a batch at a time to keep them out of memory. */
async function* inserts(db: Database, { name, columns, values }: Table) {
  await db.query(
    `declare backup_rows no scroll cursor for
     select concat_ws(', ', ${values}) as row from ${name}`,
  );
  while (true) {
    const { rows } = await db.query<{ row: string }>(
      `fetch ${ROWS_PER_INSERT} from backup_rows`,
    );
    if (!rows.length) break;
    const lines = rows.map(({ row }) => `(${row})`).join(",\n");
    yield `insert into ${name} (${columns}) values\n${lines};\n`;
  }
  await db.query("close backup_rows");
}
