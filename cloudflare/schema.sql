PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE,
  phone TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user', status TEXT NOT NULL DEFAULT 'Active',
  created_at TEXT NOT NULL, block_reason TEXT DEFAULT ''
);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, expires_at TEXT,
  user_agent TEXT, ip_address TEXT
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id, created_at);
CREATE TABLE IF NOT EXISTS blocked_contacts (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  email TEXT, phone TEXT, reason TEXT, blocked_at TEXT
);
CREATE INDEX IF NOT EXISTS blocked_email_phone ON blocked_contacts(email, phone);
CREATE TABLE IF NOT EXISTS reports (
  id TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  title TEXT, issue TEXT, description TEXT, location TEXT, governorate TEXT,
  priority TEXT, name TEXT, phone TEXT, contact TEXT, email TEXT, lat TEXT,
  lng TEXT, map_link TEXT, media_name TEXT, media_type TEXT, media_data TEXT,
  status TEXT NOT NULL DEFAULT 'Pending', created_at TEXT
);
CREATE INDEX IF NOT EXISTS reports_user ON reports(user_id, created_at);
CREATE INDEX IF NOT EXISTS reports_status ON reports(status, created_at);
CREATE TABLE IF NOT EXISTS explore_reports (
  report_id TEXT PRIMARY KEY REFERENCES reports(id) ON DELETE CASCADE,
  latitude REAL NOT NULL, longitude REAL NOT NULL, public_photo BLOB,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS explore_coordinates ON explore_reports(latitude, longitude);
CREATE TABLE IF NOT EXISTS explore_demo_reports (
  report_id TEXT PRIMARY KEY REFERENCES reports(id) ON DELETE CASCADE,
  dataset TEXT NOT NULL, area TEXT NOT NULL, department TEXT NOT NULL,
  verification TEXT NOT NULL, confirmations INTEGER NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS explore_confirmations (
  report_id TEXT NOT NULL REFERENCES explore_reports(report_id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(report_id, user_id)
);
CREATE INDEX IF NOT EXISTS explore_confirmation_rate ON explore_confirmations(user_id, created_at);
CREATE TABLE IF NOT EXISTS report_submissions (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  submission_key TEXT NOT NULL, report_id TEXT REFERENCES reports(id) ON DELETE CASCADE,
  payload_hash TEXT NOT NULL, PRIMARY KEY(user_id, submission_key)
);
CREATE TABLE IF NOT EXISTS requests (
  id TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  service TEXT, price TEXT, name TEXT, email TEXT, phone TEXT, address TEXT,
  governorate TEXT, lat TEXT, lng TEXT, map_link TEXT, payment_method TEXT,
  status TEXT NOT NULL DEFAULT 'Pending', created_at TEXT
);
CREATE INDEX IF NOT EXISTS requests_user ON requests(user_id, created_at);
CREATE TABLE IF NOT EXISTS request_tow_details (
  request_id TEXT PRIMARY KEY REFERENCES requests(id) ON DELETE CASCADE, details TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS service_providers (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, phone TEXT NOT NULL,
  email TEXT, service_type_id INTEGER, governorate_id INTEGER, rating REAL,
  active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS request_assignments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  request_id TEXT NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
  provider_id INTEGER REFERENCES service_providers(id) ON DELETE SET NULL,
  assigned_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  assigned_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  accepted_at TEXT, arrived_at TEXT, completed_at TEXT, notes TEXT
);
CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL, message TEXT NOT NULL, related_type TEXT, related_id TEXT,
  read_at TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS notifications_user ON notifications(user_id, read_at, created_at);
CREATE TABLE IF NOT EXISTS report_status_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  report_id TEXT NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
  old_status TEXT, new_status TEXT NOT NULL, changed_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  note TEXT, changed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
