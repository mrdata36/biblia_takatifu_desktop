import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { migrateDatabase } from "./schema";
import type { BibleDatabase } from "./database-types";

export function getDatabaseFilePath(userDataPath: string): string {
  return path.join(userDataPath, "database", "mrdata-bible.sqlite");
}

export function openBibleDatabase(filePath: string): BibleDatabase {
  if (filePath !== ":memory:") {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
  }

  const database = new Database(filePath, {
    timeout: 5_000,
  });

  try {
    database.pragma("foreign_keys = ON");
    database.pragma("busy_timeout = 5000");
    if (filePath !== ":memory:") {
      database.pragma("journal_mode = WAL");
      database.pragma("synchronous = FULL");
    }
    migrateDatabase(database);
    return database;
  } catch (error) {
    database.close();
    throw error;
  }
}
