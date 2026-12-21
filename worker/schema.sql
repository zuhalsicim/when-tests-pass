-- Copyright 2026 Zuhal Karadavut
-- SPDX-License-Identifier: Apache-2.0
CREATE TABLE IF NOT EXISTS pitches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  sender_name TEXT NOT NULL,
  team_name TEXT NOT NULL,
  reply_email TEXT NOT NULL,
  domain_track TEXT NOT NULL,
  contract_model TEXT NOT NULL,
  solved_count INTEGER NOT NULL DEFAULT 0,
  problem_note TEXT NOT NULL,
  email_status TEXT NOT NULL DEFAULT 'pending'
);

CREATE INDEX IF NOT EXISTS idx_pitches_created_at ON pitches(created_at DESC);
