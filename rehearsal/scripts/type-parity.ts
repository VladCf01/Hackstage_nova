/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Offline check that the `pg` path hands back the same JS values as PGlite. No database server needed: for each
 * SQL expression PGlite gives the value it returns today and the type OID; the same expression cast to text is
 * what a Postgres server sends over the wire in text format, and that text goes through the parser the pg Pool
 * uses (pgTypes). Run with `npm run type-parity`.
 */
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { pgTypes } from "../src/db/pg";

const cases: [string, string][] = [
  ["int2", "5::int2"], ["int4", "-7::int4"], ["serial max", "2147483647::int4"],
  ["int8 small (count/sum)", "(select count(*) from generate_series(1,12))"],
  ["int8 sum(int4)", "(select sum(x) from generate_series(1,100) x)"],
  ["int8 above 2^53", "9007199254740993::int8"], ["int8 negative", "-42::int8"],
  ["numeric", "1.50::numeric"], ["numeric sum", "(select sum(x::numeric) from generate_series(1,3) x)"],
  ["float8", "1.25::float8"], ["float4", "3.5::float4"], ["real double", "random()*0 + 0.1"],
  ["bool true", "true"], ["bool false", "false"],
  ["timestamptz micros", "'2026-12-08 09:52:39.123456+00'::timestamptz"], ["timestamp (not used)", "'2026-12-08 09:52:39.5'::timestamp"], ["timestamptz fixed", "'2026-12-08 09:52:39.645+02'::timestamptz"],
  ["timestamptz date_trunc", "date_trunc('month', now()) + interval '2 month'"],
  ["date", "'2026-01-02'::date"],
  ["jsonb object", `'{"a":[1,2],"b":"x"}'::jsonb`], ["jsonb array", `'["a","b"]'::jsonb`], ["json", `'{"a":1}'::json`],
  ["text", "'ăîșțâ x'::text"], ["null int", "null::int"], ["null int8", "null::int8"], ["null timestamptz", "null::timestamptz"],
  ["interval (not used)", "interval '1 day 2 hours'"], ["int8[] (not used)", "array[1,2]::int8[]"], ["int4[] (not used)", "array[1,2]::int4[]"],
];

const same = (a: unknown, b: unknown) =>
  a instanceof Date && b instanceof Date ? assert.equal(a.getTime(), b.getTime()) : assert.deepStrictEqual(a, b);

async function main() {
  const db = new PGlite();
  await db.waitReady;
  let bad = 0;
  for (const [name, expr] of cases) {
    const v = await db.query(`select ${expr} as v`);
    const t = await db.query(`select (${expr})::text as v`);
    const oid = v.fields[0].dataTypeID;
    const text = (t.rows[0] as any).v as string | null;
    const expected = (v.rows[0] as any).v;
    // pg skips the parser for NULL
    const got = text === null ? null : (pgTypes.getTypeParser(oid, "text") as (s: string) => unknown)(text);
    let ok = true;
    try {
      same(expected, got);
    } catch {
      ok = false;
    }
    if (!ok) bad++;
    const show = (x: unknown) => (x instanceof Date ? `Date(${x.toISOString()})` : typeof x === "bigint" ? `${x}n` : JSON.stringify(x));
    console.log(`${ok ? "same " : "DIFF "} oid ${String(oid).padEnd(5)} ${name.padEnd(24)} pglite=${typeof expected}:${show(expected)}  pg=${typeof got}:${show(got)}`);
  }
  console.log(bad ? `\n${bad} DIFFERENCES` : "\nALL SAME");
  process.exit(bad ? 1 : 0);
}
main();
