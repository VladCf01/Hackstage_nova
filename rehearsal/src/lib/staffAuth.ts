import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import type { Db } from "@/db";
import { AppError } from "./errors";
import { STAFF_COOKIE, staffAuthEnabled, verifyStaff } from "./staffSession";

/** Passwords: scrypt, stored as "scrypt$<salt hex>$<hash hex>". */
export function hashPassword(pw: string): string {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString("hex")}$${scryptSync(pw, salt, 32).toString("hex")}`;
}

function checkPassword(pw: string, stored: string): boolean {
  const [alg, saltHex, hashHex] = stored.split("$");
  if (alg !== "scrypt" || !saltHex || !hashHex) return false;
  const want = Buffer.from(hashHex, "hex");
  const got = scryptSync(pw, Buffer.from(saltHex, "hex"), want.length);
  return timingSafeEqual(want, got);
}

export interface StaffUser { id: number; username: string; name: string; role: string }

export async function loginStaff(db: Db, username: string, password: string): Promise<StaffUser> {
  if (!staffAuthEnabled()) throw new AppError("STAFF_AUTH_OFF", "Autentificarea Global nu e configurată (lipsește STAFF_SESSION_SECRET)", 503);
  const u = await db.one<StaffUser & { password_hash: string }>("select * from staff_users where lower(username)=lower($1)", [username.trim()]);
  if (!u || !checkPassword(password, u.password_hash)) throw new AppError("BAD_LOGIN", "Utilizator sau parolă greșită", 401);
  return { id: u.id, username: u.username, name: u.name, role: u.role };
}

/** The signed-in staff user for a request (route handlers), or a 401. */
export async function requireStaff(db: Db, req: Request): Promise<StaffUser> {
  if (!staffAuthEnabled()) return { id: 0, username: "staff", name: "Staff", role: "label" }; // sign-in not configured
  const cookie = req.headers.get("cookie") ?? "";
  const token = cookie.split(/;\s*/).find((c) => c.startsWith(`${STAFF_COOKIE}=`))?.slice(STAFF_COOKIE.length + 1);
  const id = await verifyStaff(token ? decodeURIComponent(token) : null);
  const u = id ? await db.one<StaffUser>("select id, username, name, role from staff_users where id=$1", [id]) : null;
  if (!u) throw new AppError("STAFF_LOGIN_REQUIRED", "Autentifică-te în zona Global", 401);
  return u;
}

/** Creates the default Global account when missing (idempotent). */
export async function ensureStaffUsers(db: Db) {
  await db.exec(`create table if not exists staff_users (
    id serial primary key,
    username text not null unique,
    name text not null,
    role text not null default 'label',
    password_hash text not null,
    created_at timestamptz not null default now())`);
  const has = await db.one("select 1 from staff_users where username='global10'");
  if (!has) {
    // demo account for the Global Records team (design-lab); change the password before any real use
    await db.query("insert into staff_users (username, name, role, password_hash) values ($1,$2,$3,$4)",
      ["global10", "Echipa Global Records", "label", hashPassword("0000")]);
  }
}
