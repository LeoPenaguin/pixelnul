// Package space keeps the spaces, their boards and who may do what on them, in SQLite. The pixels of a board
// are in Redis (package board); accounts and sessions too (package account), referred to here by user id.
package space

import (
	"context"
	"database/sql"
	"errors"
	"fmt"

	_ "modernc.org/sqlite" // the "sqlite" driver, in pure Go: no C toolchain to build
)

// ErrNotFound is the error of a board that does not exist.
var ErrNotFound = errors.New("not found")

// Store keeps the spaces and boards in a SQLite file.
// ponytail: one connection, so writes never wait on each other's locks; enough for a few hundred requests a
// second. Open a pool with WAL readers if reads become the limit.
type Store struct{ db *sql.DB }

// Public is the space of the public board (board.Main), owned by the site's admins.
const Public = "pixelnul"

// migrations bring the schema up to date, one step per version (PRAGMA user_version): only append.
var migrations = []string{`
CREATE TABLE spaces (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  invitation TEXT NOT NULL DEFAULT '',
  created INTEGER NOT NULL
);
CREATE TABLE space_roles (
  space TEXT NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  user TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('owner', 'admin')),
  PRIMARY KEY (space, user)
);
CREATE INDEX space_roles_user ON space_roles(user);
CREATE TABLE boards (
  id TEXT PRIMARY KEY,
  space TEXT NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  size TEXT NOT NULL,
  see TEXT NOT NULL CHECK (see IN ('everyone', 'signedin', 'invited')),
  place TEXT NOT NULL CHECK (place IN ('signedin', 'invited', 'team')),
  ends INTEGER,
  invitation TEXT NOT NULL DEFAULT '',
  picture BLOB,
  created INTEGER NOT NULL
);
CREATE INDEX boards_space ON boards(space);
CREATE TABLE board_people (
  board TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  user TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT '' CHECK (role IN ('', 'admin', 'player', 'viewer', 'banned')),
  pseudo TEXT NOT NULL DEFAULT '',
  pkey TEXT,
  PRIMARY KEY (board, user),
  UNIQUE (board, pkey)
);
CREATE INDEX board_people_user ON board_people(user);
INSERT INTO spaces (id, name, created) VALUES ('pixelnul', 'pixelnul', 0);
INSERT INTO boards (id, space, title, size, see, place, created)
  VALUES ('main', 'pixelnul', 'pixelnul', 'L', 'everyone', 'signedin', 0);
`}

// Open opens (or creates) the database at path and brings its schema up to date. ":memory:" makes a
// throwaway one, for tests.
func Open(ctx context.Context, path string) (*Store, error) {
	// sql.Open only fails on an unknown driver name; the file is opened by the first query.
	database, _ := sql.Open("sqlite", "file:"+path+"?_pragma=foreign_keys(1)&_pragma=busy_timeout(5000)&_pragma=journal_mode(WAL)")
	database.SetMaxOpenConns(1)
	if err := migrate(ctx, database); err != nil {
		_ = database.Close()
		return nil, err
	}
	return &Store{database}, nil
}

// migrate runs the migrations the database has not seen yet, each in its own transaction.
func migrate(ctx context.Context, database *sql.DB) error {
	var version int
	if err := database.QueryRowContext(ctx, "PRAGMA user_version").Scan(&version); err != nil {
		return fmt.Errorf("sqlite: %w", err)
	}
	for step := version; step < len(migrations); step++ {
		err := inTx(ctx, database, func(transaction *sql.Tx) error {
			if _, err := transaction.ExecContext(ctx, migrations[step]); err != nil {
				return err
			}
			_, err := transaction.ExecContext(ctx, fmt.Sprintf("PRAGMA user_version = %d", step+1))
			return err
		})
		if err != nil {
			return fmt.Errorf("sqlite migration %d: %w", step+1, err)
		}
	}
	return nil
}

// inTx runs f in a transaction, committed if f succeeds.
func inTx(ctx context.Context, database *sql.DB, f func(*sql.Tx) error) error {
	transaction, err := database.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	if err := f(transaction); err != nil {
		_ = transaction.Rollback()
		return err
	}
	return transaction.Commit()
}

// Close closes the database.
func (s *Store) Close() error { return s.db.Close() }

// noRow turns "no row" into ErrNotFound.
func noRow(err error) error {
	if errors.Is(err, sql.ErrNoRows) {
		return ErrNotFound
	}
	return err
}
