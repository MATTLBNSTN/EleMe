import { getDb } from "@/lib/db";

export interface UserRow {
  id: number;
  email: string;
  password_hash: string;
  created_at: string;
}

export interface ProfileRow {
  user_id: number;
  display_name: string | null;
  skin_type: string | null;
  concerns: string | null;
  allergies: string | null;
  first_name: string | null;
  last_name: string | null;
  age: number | null;
  region: string | null;
  gender: string | null;
  fitzpatrick: string | null;
  foundation: string | null;
  conditions: string | null;
  lifestyle: string | null;
  created_at: string;
  updated_at: string;
}

export function getUserByEmail(email: string): UserRow | undefined {
  return getDb()
    .prepare("SELECT * FROM users WHERE email = ?")
    .get(email.toLowerCase()) as UserRow | undefined;
}

export function getUserById(id: number): UserRow | undefined {
  return getDb().prepare("SELECT * FROM users WHERE id = ?").get(id) as
    | UserRow
    | undefined;
}

export function createUser(email: string, passwordHash: string): number {
  const db = getDb();
  const now = new Date().toISOString();
  const info = db
    .prepare("INSERT INTO users (email, password_hash, created_at) VALUES (?, ?, ?)")
    .run(email.toLowerCase(), passwordHash, now);
  return Number(info.lastInsertRowid);
}

export function getProfile(userId: number): ProfileRow | undefined {
  return getDb()
    .prepare("SELECT * FROM profiles WHERE user_id = ?")
    .get(userId) as ProfileRow | undefined;
}

export interface ProfileInput {
  first_name: string;
  last_name: string;
  age: number | null;
  region: string;
  gender: string;
  fitzpatrick: string;
  foundation: string;
  conditions: string;
  lifestyle: string;
  skin_type: string;
  concerns: string;
  allergies: string;
}

export function upsertProfile(userId: number, data: ProfileInput): void {
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO profiles
       (user_id, first_name, last_name, age, region, gender, fitzpatrick, foundation, conditions, lifestyle, skin_type, concerns, allergies, created_at, updated_at)
     VALUES
       (@user_id, @first_name, @last_name, @age, @region, @gender, @fitzpatrick, @foundation, @conditions, @lifestyle, @skin_type, @concerns, @allergies, @created_at, @updated_at)
     ON CONFLICT(user_id) DO UPDATE SET
       first_name = excluded.first_name,
       last_name = excluded.last_name,
       age = excluded.age,
       region = excluded.region,
       gender = excluded.gender,
       fitzpatrick = excluded.fitzpatrick,
       foundation = excluded.foundation,
       conditions = excluded.conditions,
       lifestyle = excluded.lifestyle,
       skin_type = excluded.skin_type,
       concerns = excluded.concerns,
       allergies = excluded.allergies,
       updated_at = excluded.updated_at`,
  ).run({
    user_id: userId,
    first_name: data.first_name,
    last_name: data.last_name,
    age: data.age,
    region: data.region,
    gender: data.gender,
    fitzpatrick: data.fitzpatrick,
    foundation: data.foundation,
    conditions: data.conditions,
    lifestyle: data.lifestyle,
    skin_type: data.skin_type,
    concerns: data.concerns,
    allergies: data.allergies,
    created_at: now,
    updated_at: now,
  });
}

/** True if the user has completed profile setup. */
export function hasProfile(userId: number): boolean {
  const row = getDb()
    .prepare("SELECT user_id FROM profiles WHERE user_id = ?")
    .get(userId) as { user_id: number } | undefined;
  return row !== undefined;
}
