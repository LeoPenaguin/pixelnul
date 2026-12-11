package space

import (
	"context"
	"errors"
	"path/filepath"
	"testing"
)

func newTestStore(t *testing.T) *Store {
	t.Helper()
	store, err := Open(context.Background(), ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = store.Close() })
	return store
}

// fail makes every statement of a kind on a table fail, from a trigger: the failure lands mid-transaction.
func fail(t *testing.T, store *Store, event, table string) {
	t.Helper()
	_, err := store.db.ExecContext(context.Background(),
		"CREATE TRIGGER fail_"+event+"_"+table+" BEFORE "+event+" ON "+table+" BEGIN SELECT RAISE(ABORT, 'refused'); END")
	if err != nil {
		t.Fatal(err)
	}
}

// exec runs statements on the store's database.
func exec(t *testing.T, store *Store, statements ...string) {
	t.Helper()
	for _, statement := range statements {
		if _, err := store.db.ExecContext(context.Background(), statement); err != nil {
			t.Fatal(statement, err)
		}
	}
}

// newBoard is board "anniv" in space "e1", owned by u1. Nothing creates boards yet but the schema's
// public one: the tests write them straight into the database.
func newBoard(t *testing.T, store *Store) Board {
	t.Helper()
	exec(t, store,
		"INSERT INTO spaces (id, name, created) VALUES ('e1', 'Espace de u1', 10)",
		"INSERT INTO space_roles (space, user, role) VALUES ('e1', 'u1', 'owner')",
		"INSERT INTO boards (id, space, title, size, see, place, created) VALUES ('anniv', 'e1', 'Anniv', 'S', 'invited', 'invited', 10)")
	board, err := store.Board(context.Background(), "anniv")
	if err != nil {
		t.Fatal(err)
	}
	return board
}

func TestOpenCreatesThePublicBoard(t *testing.T) {
	store := newTestStore(t)
	board, err := store.Board(context.Background(), "main")
	if err != nil || board.Space != Public || board.Size != "L" || board.See != Everyone || board.Place != SignedIn {
		t.Errorf("main = %+v, %v", board, err)
	}
	if _, err := store.Board(context.Background(), "nope"); !errors.Is(err, ErrNotFound) {
		t.Errorf("unknown board: %v", err)
	}
}

func TestOpenKeepsAFileAndMigratesOnce(t *testing.T) {
	path := filepath.Join(t.TempDir(), "pixelnul.db")
	ctx := context.Background()
	store, err := Open(ctx, path)
	if err != nil {
		t.Fatal(err)
	}
	created := newBoard(t, store)
	_ = store.Close()
	store, err = Open(ctx, path)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = store.Close() }()
	if _, err := store.Board(ctx, created.ID); err != nil {
		t.Errorf("reopened: %v", err)
	}
}

func TestOpenErrors(t *testing.T) {
	ctx := context.Background()
	if _, err := Open(ctx, filepath.Join(t.TempDir(), "missing", "x.db")); err == nil {
		t.Error("a directory that does not exist: want an error")
	}
	cancelled, cancel := context.WithCancel(ctx)
	cancel()
	if _, err := Open(cancelled, ":memory:"); err == nil {
		t.Error("cancelled: want an error")
	}
	saved := migrations
	defer func() { migrations = saved }()
	migrations = []string{"not sql"}
	if _, err := Open(ctx, ":memory:"); err == nil {
		t.Error("a broken migration: want an error")
	}
	migrations = []string{"SELECT 1; PRAGMA nope = (", "SELECT 1"}
	if _, err := Open(ctx, ":memory:"); err == nil {
		t.Error("a migration failing after its first statement: want an error")
	}
}

func TestAllBoardsListsEveryBoardOldestFirst(t *testing.T) {
	store := newTestStore(t)
	board := newBoard(t, store)
	all, err := store.AllBoards(context.Background())
	if err != nil || len(all) != 2 || all[0].ID != "main" || all[1] != board {
		t.Errorf("all = %+v, %v", all, err)
	}
}

func TestRolesReadsBothRolesAtOnce(t *testing.T) {
	store := newTestStore(t)
	ctx := context.Background()
	board := newBoard(t, store)
	exec(t, store, "INSERT INTO board_people (board, user, role) VALUES ('anniv', 'u1', 'admin')")
	if spaceRole, role, err := store.Roles(ctx, &board, "u1"); err != nil || spaceRole != Owner || role != Admin {
		t.Errorf("u1 = %q %q %v", spaceRole, role, err)
	}
	if spaceRole, role, err := store.Roles(ctx, &board, "u2"); err != nil || spaceRole != "" || role != "" {
		t.Errorf("nobody = %q %q %v", spaceRole, role, err)
	}
}

func TestRolesAreGivenAndTakenBack(t *testing.T) {
	store := newTestStore(t)
	ctx := context.Background()
	board := newBoard(t, store)
	_ = store.SetRole(ctx, board.ID, "u3", Viewer)
	_ = store.SetRole(ctx, board.ID, "u2", Viewer)
	if err := store.SetRole(ctx, board.ID, "u2", Admin); err != nil {
		t.Fatal(err)
	}
	people, err := store.People(ctx, board.ID)
	if err != nil || len(people) != 2 || people[0] != (Person{"u2", Admin}) || people[1] != (Person{"u3", Viewer}) {
		t.Errorf("people = %+v, %v", people, err)
	}
	_ = store.SetRole(ctx, board.ID, "u2", "")
	if people, _ := store.People(ctx, board.ID); len(people) != 1 {
		t.Errorf("after taking it back = %+v", people)
	}
	if err := store.SetRole(ctx, board.ID, "u2", "nope"); err == nil {
		t.Error("an unknown role: want an error")
	}
}

func TestSetAccess(t *testing.T) {
	store := newTestStore(t)
	ctx := context.Background()
	if err := store.SetAccess(ctx, "main", Invited, Team); err != nil {
		t.Fatal(err)
	}
	if board, _ := store.Board(ctx, "main"); board.See != Invited || board.Place != Team {
		t.Errorf("main = %+v", board)
	}
	if err := store.SetAccess(ctx, "main", "nope", Team); err == nil {
		t.Error("an unknown setting: want an error")
	}
}

func TestForgetUserLeavesEverySpaceAndBoard(t *testing.T) {
	store := newTestStore(t)
	ctx := context.Background()
	board := newBoard(t, store)
	exec(t, store, "INSERT INTO board_people (board, user, role) VALUES ('anniv', 'u1', 'player')")
	if err := store.ForgetUser(ctx, "u1"); err != nil {
		t.Fatal(err)
	}
	if spaceRole, role, _ := store.Roles(ctx, &board, "u1"); spaceRole != "" || role != "" {
		t.Errorf("roles left: %q %q", spaceRole, role)
	}
}

func TestRights(t *testing.T) {
	private := &Board{See: Invited, Place: Invited}
	open := &Board{See: Everyone, Place: SignedIn}
	showcase := &Board{See: Everyone, Place: Team}
	members := &Board{See: SignedIn, Place: Invited}
	cases := []struct {
		name  string
		board *Board
		who   Who
		want  Access
	}{
		{"site admin", private, Who{SignedIn: true, SiteAdmin: true}, Access{true, true, true, true}},
		{"owner", private, Who{SignedIn: true, SpaceRole: Owner}, Access{true, true, true, true}},
		{"space admin", private, Who{SignedIn: true, SpaceRole: Admin}, Access{true, true, true, false}},
		{"board admin", private, Who{SignedIn: true, Role: Admin}, Access{true, true, true, false}},
		{"stranger on a private board", private, Who{SignedIn: true}, Access{}},
		{"player on a private board", private, Who{SignedIn: true, Role: Player}, Access{See: true, Place: true}},
		{"viewer on a private board", private, Who{SignedIn: true, Role: Viewer}, Access{See: true}},
		{"banned on an open board", open, Who{SignedIn: true, Role: Banned}, Access{See: true}},
		{"banned on a private board", private, Who{SignedIn: true, Role: Banned}, Access{}},
		{"signed out on an open board", open, Who{}, Access{See: true}},
		{"signed in on an open board", open, Who{SignedIn: true}, Access{See: true, Place: true}},
		{"player where only the team places", showcase, Who{SignedIn: true, Role: Player}, Access{See: true}},
		{"signed out where signed in see", members, Who{}, Access{}},
		{"signed in, not invited", members, Who{SignedIn: true}, Access{See: true}},
	}
	for _, c := range cases {
		if got := Rights(c.board, c.who); got != c.want {
			t.Errorf("%s: %+v; want %+v", c.name, got, c.want)
		}
	}
}

func TestErrorsOfAClosedDatabase(t *testing.T) {
	store := newTestStore(t)
	ctx := context.Background()
	board := newBoard(t, store)
	_ = store.Close()
	calls := map[string]func() error{
		"Board":      func() error { _, err := store.Board(ctx, board.ID); return err },
		"AllBoards":  func() error { _, err := store.AllBoards(ctx); return err },
		"Roles":      func() error { _, _, err := store.Roles(ctx, &board, "u1"); return err },
		"ForgetUser": func() error { return store.ForgetUser(ctx, "u1") },
		"People":     func() error { _, err := store.People(ctx, board.ID); return err },
		"SetRole":    func() error { return store.SetRole(ctx, board.ID, "u1", "") },
		"SetAccess":  func() error { return store.SetAccess(ctx, board.ID, Everyone, Team) },
	}
	for name, call := range calls {
		if err := call(); err == nil {
			t.Errorf("%s: want an error", name)
		}
	}
}

func TestErrorsMidTransaction(t *testing.T) {
	store := newTestStore(t)
	exec(t, store, "INSERT INTO space_roles (space, user, role) VALUES ('pixelnul', 'u2', 'admin')")
	fail(t, store, "DELETE", "space_roles")
	if err := store.ForgetUser(context.Background(), "u2"); err == nil {
		t.Error("ForgetUser of the space roles: want an error")
	}
	other := newTestStore(t)
	exec(t, other, "INSERT INTO board_people (board, user, role) VALUES ('main', 'u9', 'banned')")
	fail(t, other, "DELETE", "board_people")
	if err := other.ForgetUser(context.Background(), "u9"); err == nil {
		t.Error("ForgetUser of the board people: want an error")
	}
}

func TestErrorsWhileReadingRows(t *testing.T) {
	store := newTestStore(t)
	// A value of the wrong type fails the scan of a row.
	exec(t, store, "PRAGMA ignore_check_constraints = 1", "UPDATE boards SET created = 'x' WHERE id = 'main'")
	if _, err := store.AllBoards(context.Background()); err == nil {
		t.Error("AllBoards: want an error")
	}
	// A NULL user cannot be read into a string: a table without the NOT NULL stands in for the real one.
	exec(t, store, "ALTER TABLE board_people RENAME TO board_people_real",
		"CREATE TABLE board_people (board, user, role, pseudo, pkey)",
		"INSERT INTO board_people VALUES ('main', NULL, 'admin', '', NULL)")
	if _, err := store.People(context.Background(), "main"); err == nil {
		t.Error("People: want an error")
	}
}
