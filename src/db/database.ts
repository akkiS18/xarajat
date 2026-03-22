import sqlite3 from 'sqlite3';
import path from 'path';

// Define the absolute path for the sqlite file
const dbPath = path.resolve(__dirname, '../../database.sqlite');

export const db = new sqlite3.Database(dbPath, (err) => {
  if (err) {
    console.error('Error opening database', err.message);
  } else {
    console.log('Connected to the SQLite database.');
    db.run(
      `CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY,
            monthly_limit INTEGER NOT NULL,
            currency TEXT DEFAULT 'UZS',
            time_zone TEXT DEFAULT 'Asia/Tashkent'
        )`,
      (err) => {
        if (err) {
          console.error('Error creating users table', err.message);
        }
      }
    );

    db.run(
      `CREATE TABLE IF NOT EXISTS history (
            user_id INTEGER,
            balance INTEGER,
            spent_today INTEGER,
            date TEXT,
            PRIMARY KEY (user_id, date),
            FOREIGN KEY (user_id) REFERENCES users (id)
        )`,
      (err) => {
        if (err) {
          console.error('Error creating history table', err.message);
        }
      }
    );
  }
});
