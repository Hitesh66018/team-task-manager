import fs from "node:fs";
import path from "node:path";
import initSqlJs from "sql.js";

const databaseFile = process.env.DATABASE_FILE || "./data/team-task-manager.sqlite";
const absoluteDatabaseFile = path.resolve(databaseFile);

let SQL;
let db;
let writeQueue = Promise.resolve();
let inTransaction = false;

export async function initDb() {
  if (db) return db;

  SQL = await initSqlJs();
  fs.mkdirSync(path.dirname(absoluteDatabaseFile), { recursive: true });

  if (fs.existsSync(absoluteDatabaseFile)) {
    db = new SQL.Database(fs.readFileSync(absoluteDatabaseFile));
  } else {
    db = new SQL.Database();
  }

  db.run("PRAGMA foreign_keys = ON;");
  migrate();
  persist();
  return db;
}

function migrate() {
  db.run(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('Admin', 'Member')),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS projects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      owner_id INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(owner_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS project_members (
      project_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('Admin', 'Member')),
      joined_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY(project_id, user_id),
      FOREIGN KEY(project_id) REFERENCES projects(id) ON DELETE CASCADE,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL CHECK(status IN ('Todo', 'In Progress', 'Done')) DEFAULT 'Todo',
      priority TEXT NOT NULL CHECK(priority IN ('Low', 'Medium', 'High')) DEFAULT 'Medium',
      assigned_to INTEGER,
      due_date TEXT,
      created_by INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(project_id) REFERENCES projects(id) ON DELETE CASCADE,
      FOREIGN KEY(assigned_to) REFERENCES users(id) ON DELETE SET NULL,
      FOREIGN KEY(created_by) REFERENCES users(id) ON DELETE CASCADE
    );
  `);
}

export function persist() {
  if (!db) return;
  fs.writeFileSync(absoluteDatabaseFile, Buffer.from(db.export()));
}

export function query(sql, params = []) {
  const statement = db.prepare(sql);
  statement.bind(params);
  const rows = [];
  while (statement.step()) rows.push(statement.getAsObject());
  statement.free();
  return rows;
}

export function get(sql, params = []) {
  return query(sql, params)[0] || null;
}

export async function run(sql, params = []) {
  if (inTransaction) {
    return runStatement(sql, params);
  }

  writeQueue = writeQueue.then(() => {
    const result = runStatement(sql, params);
    persist();
    return result;
  });
  return writeQueue;
}

export async function transaction(callback) {
  writeQueue = writeQueue.then(async () => {
    db.run("BEGIN TRANSACTION;");
    inTransaction = true;
    try {
      const result = await callback();
      inTransaction = false;
      db.run("COMMIT;");
      persist();
      return result;
    } catch (error) {
      inTransaction = false;
      db.run("ROLLBACK;");
      throw error;
    }
  });
  return writeQueue;
}

function runStatement(sql, params = []) {
  const statement = db.prepare(sql);
  statement.run(params);
  statement.free();
  const id = Number(get("SELECT last_insert_rowid() AS id").id);
  return { id };
}
