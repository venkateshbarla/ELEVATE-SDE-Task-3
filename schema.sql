PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS admins (
 username TEXT PRIMARY KEY, salt TEXT NOT NULL, password BLOB NOT NULL
);
CREATE TABLE IF NOT EXISTS applications (
 applicationId TEXT PRIMARY KEY, name TEXT NOT NULL, phone TEXT NOT NULL,
 gender TEXT NOT NULL, city TEXT NOT NULL, state TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('Pending','Approved','Rejected')),
 submittedAt TEXT NOT NULL, reason TEXT
);
CREATE TABLE IF NOT EXISTS certificates (
 certificateId TEXT PRIMARY KEY,
 applicationId TEXT NOT NULL UNIQUE REFERENCES applications(applicationId),
 issuedOn TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('Valid','Revoked'))
);
