package space

import (
	"context"
	"database/sql"
)

// Roles. On an space: Owner, Admin. On a board: Admin, Player, Viewer, Banned.
const (
	Owner  = "owner"
	Admin  = "admin"
	Player = "player"
	Viewer = "viewer"
	Banned = "banned"
)

// Roles returns a user's role on a board's space and on the board ("" for none), in one read.
func (s *Store) Roles(ctx context.Context, board *Board, user string) (spaceRole, role string, err error) {
	err = s.db.QueryRowContext(ctx, `SELECT
  coalesce((SELECT role FROM space_roles WHERE space = ? AND user = ?), ''),
  coalesce((SELECT role FROM board_people WHERE board = ? AND user = ?), '')`,
		board.Space, user, board.ID, user).Scan(&spaceRole, &role)
	return spaceRole, role, err
}

// Person is someone with a role on a board.
type Person struct {
	User string
	Role string
}

// People lists the people with a role on a board.
func (s *Store) People(ctx context.Context, boardID string) ([]Person, error) {
	rows, err := s.db.QueryContext(ctx, "SELECT user, role FROM board_people WHERE board = ? AND role <> '' ORDER BY user", boardID)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	people := []Person{}
	for rows.Next() {
		var p Person
		if err := rows.Scan(&p.User, &p.Role); err != nil {
			return nil, err
		}
		people = append(people, p)
	}
	return people, rows.Err()
}

// SetRole gives a user a role on a board (Admin, Player, Viewer, Banned), or takes it back ("").
func (s *Store) SetRole(ctx context.Context, boardID, user, role string) error {
	if role == "" {
		_, err := s.db.ExecContext(ctx, "DELETE FROM board_people WHERE board = ? AND user = ?", boardID, user)
		return err
	}
	_, err := s.db.ExecContext(ctx, `INSERT INTO board_people (board, user, role) VALUES (?, ?, ?)
ON CONFLICT (board, user) DO UPDATE SET role = excluded.role`, boardID, user, role)
	return err
}

// ForgetUser removes a deleted account from every space and board.
func (s *Store) ForgetUser(ctx context.Context, user string) error {
	return inTx(ctx, s.db, func(transaction *sql.Tx) error {
		if _, err := transaction.ExecContext(ctx, "DELETE FROM space_roles WHERE user = ?", user); err != nil {
			return err
		}
		_, err := transaction.ExecContext(ctx, "DELETE FROM board_people WHERE user = ?", user)
		return err
	})
}
