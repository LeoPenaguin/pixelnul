package space

import "context"

// Who may see a board (Board.See) and place pixels on it (Board.Place).
const (
	Everyone = "everyone" // even signed out (See only)
	SignedIn = "signedin" // any signed-in account
	Invited  = "invited"  // the people invited, and the team
	Team     = "team"     // the space's owners and administrators, and the board's (Place only)
)

// Board is a board's settings.
type Board struct {
	ID          string `json:"id"`
	Space       string `json:"-"` // never shown to players: they must not see two boards share an space
	Title       string `json:"title"`
	Description string `json:"description"`
	Size        string `json:"size"` // a key of board.Sizes
	See         string `json:"see"`
	Place       string `json:"place"`
	Created     int64  `json:"created"`
}

const boardColumns = "id, space, title, description, size, see, place, created"

// scanBoard reads a row of boardColumns.
func scanBoard(row interface{ Scan(dest ...any) error }) (Board, error) {
	var board Board
	err := row.Scan(&board.ID, &board.Space, &board.Title, &board.Description, &board.Size, &board.See, &board.Place, &board.Created)
	return board, err
}

// Board returns a board's settings; ErrNotFound if there is none.
func (s *Store) Board(ctx context.Context, id string) (Board, error) {
	b, err := scanBoard(s.db.QueryRowContext(ctx, "SELECT "+boardColumns+" FROM boards WHERE id = ?", id))
	return b, noRow(err)
}

// SetAccess saves who may see a board and who may place pixels on it.
func (s *Store) SetAccess(ctx context.Context, id, see, place string) error {
	_, err := s.db.ExecContext(ctx, "UPDATE boards SET see = ?, place = ? WHERE id = ?", see, place, id)
	return err
}

// AllBoards lists every board, oldest first.
func (s *Store) AllBoards(ctx context.Context) ([]Board, error) {
	rows, err := s.db.QueryContext(ctx, "SELECT "+boardColumns+" FROM boards ORDER BY created, id")
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	boards := []Board{}
	for rows.Next() {
		b, err := scanBoard(rows)
		if err != nil {
			return nil, err
		}
		boards = append(boards, b)
	}
	return boards, rows.Err()
}
