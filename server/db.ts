import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import {
  LocationSource,
  SurveyAnswers,
  SurveyLocation,
  SurveyResponseRecord,
} from '../shared/survey.js';

let dbInstance: DatabaseSync | null = null;
let currentDbPath: string | null = null;

export function getDb(customPath?: string): DatabaseSync {
  const targetPath = customPath || process.env.DB_PATH || path.join(process.cwd(), 'data', 'survey.db');
  if (dbInstance && currentDbPath === targetPath) {
    return dbInstance;
  }

  if (targetPath !== ':memory:') {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  }

  const db = new DatabaseSync(targetPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS survey_responses (
      id TEXT PRIMARY KEY,
      submitted_at TEXT NOT NULL,
      city TEXT,
      state TEXT,
      country TEXT,
      location_source TEXT CHECK(location_source IN ('GPS', 'IP', 'Manual') OR location_source IS NULL),
      q1 TEXT NOT NULL,
      q2 TEXT NOT NULL,
      q3 TEXT NOT NULL,
      q4 TEXT NOT NULL,
      q5 TEXT NOT NULL,
      q6 TEXT NOT NULL,
      q7 TEXT NOT NULL,
      q8 TEXT NOT NULL,
      q9 TEXT NOT NULL,
      q10 TEXT NOT NULL,
      q11 TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_responses_submitted_at ON survey_responses(submitted_at DESC);
    CREATE INDEX IF NOT EXISTS idx_responses_city ON survey_responses(city);
  `);

  dbInstance = db;
  currentDbPath = targetPath;
  return db;
}

export function closeDb(): void {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
    currentDbPath = null;
  }
}

export function insertSurveyResponse(
  answers: SurveyAnswers,
  location: SurveyLocation,
  db: DatabaseSync = getDb()
): SurveyResponseRecord {
  const id = crypto.randomUUID();
  const submittedAt = new Date().toISOString();

  const city = location.city || null;
  const state = location.state || null;
  const country = location.country || null;
  const locationSource: LocationSource | null =
    city || state || country ? location.source : null;

  const stmt = db.prepare(`
    INSERT INTO survey_responses (
      id, submitted_at, city, state, country, location_source,
      q1, q2, q3, q4, q5, q6, q7, q8, q9, q10, q11
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  stmt.run(
    id,
    submittedAt,
    city,
    state,
    country,
    locationSource,
    JSON.stringify(answers.q1),
    JSON.stringify(answers.q2),
    JSON.stringify(answers.q3),
    JSON.stringify(answers.q4),
    JSON.stringify(answers.q5),
    JSON.stringify(answers.q6),
    JSON.stringify(answers.q7),
    JSON.stringify(answers.q8),
    JSON.stringify(answers.q9),
    JSON.stringify(answers.q10),
    JSON.stringify(answers.q11)
  );

  return {
    id,
    submittedAt,
    city,
    state,
    country,
    locationSource,
    ...answers,
  };
}

interface RawRow {
  id: string;
  submitted_at: string;
  city: string | null;
  state: string | null;
  country: string | null;
  location_source: LocationSource | null;
  q1: string;
  q2: string;
  q3: string;
  q4: string;
  q5: string;
  q6: string;
  q7: string;
  q8: string;
  q9: string;
  q10: string;
  q11: string;
}

function parseAnswerArray(raw: string): string[] {
  try {
    const val = JSON.parse(raw);
    if (Array.isArray(val)) {
      return val.filter((x): x is string => typeof x === 'string');
    }
    if (typeof val === 'string' && val) {
      return [val];
    }
  } catch {
    if (typeof raw === 'string' && raw) {
      return [raw];
    }
  }
  return [];
}

function mapRow(row: RawRow): SurveyResponseRecord {
  return {
    id: row.id,
    submittedAt: row.submitted_at,
    city: row.city,
    state: row.state,
    country: row.country,
    locationSource: row.location_source,
    q1: parseAnswerArray(row.q1),
    q2: parseAnswerArray(row.q2),
    q3: parseAnswerArray(row.q3),
    q4: parseAnswerArray(row.q4),
    q5: parseAnswerArray(row.q5),
    q6: parseAnswerArray(row.q6),
    q7: parseAnswerArray(row.q7),
    q8: parseAnswerArray(row.q8),
    q9: parseAnswerArray(row.q9),
    q10: parseAnswerArray(row.q10),
    q11: parseAnswerArray(row.q11),
  };
}

export function listSurveyResponses(db: DatabaseSync = getDb()): SurveyResponseRecord[] {
  const rows = db
    .prepare('SELECT * FROM survey_responses ORDER BY submitted_at DESC')
    .all() as unknown as RawRow[];
  return rows.map(mapRow);
}

export function getSurveyResponseById(id: string, db: DatabaseSync = getDb()): SurveyResponseRecord | null {
  const row = db
    .prepare('SELECT * FROM survey_responses WHERE id = ?')
    .get(id) as unknown as RawRow | undefined;
  return row ? mapRow(row) : null;
}
