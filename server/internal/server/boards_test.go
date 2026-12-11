package server

import (
	"context"
	"database/sql"
	"encoding/json"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/LeoPenaguin/pixelnul/server/internal/board"
	"github.com/LeoPenaguin/pixelnul/server/internal/space"

	_ "modernc.org/sqlite" // a second connection to the test database
)

// Boards other than the public one: nothing creates them yet, so the tests write them straight into the
// database, to check that the routes follow each board's rights.

// userID is the account id of a session.
func userID(t *testing.T, env testEnv, tok string) string {
	t.Helper()
	u, ok, err := env.s.accounts.SessionUser(context.Background(), tok)
	if !ok || err != nil {
		t.Fatal("no such session", err)
	}
	return u.ID
}

// sqlExec runs statements on the test database from another connection, foreign keys off: to add rows, or
// break it (rename a table, add a failing trigger) under a running server.
func sqlExec(t *testing.T, env testEnv, statements ...string) {
	t.Helper()
	database, err := sql.Open("sqlite", "file:"+env.db+"?_pragma=busy_timeout(5000)")
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = database.Close() }()
	for _, statement := range statements {
		if _, err := database.ExecContext(context.Background(), statement); err != nil {
			t.Fatal(statement, err)
		}
	}
}

// newBoard writes board "anniv" (size S) in a new space owned by the account of tok; returns its id.
func newBoard(t *testing.T, env testEnv, tok, see, place string) string {
	t.Helper()
	sqlExec(t, env,
		"INSERT INTO spaces (id, name, created) VALUES ('e1', 'Espace', 1)",
		"INSERT INTO space_roles (space, user, role) VALUES ('e1', '"+userID(t, env, tok)+"', 'owner')",
		"INSERT INTO boards (id, space, title, size, see, place, created) VALUES ('anniv', 'e1', 'Anniv', 'S', '"+see+"', '"+place+"', 1)")
	return "anniv"
}

// setRole gives the account of tok a role on a board.
func setRole(t *testing.T, env testEnv, id, tok, role string) {
	t.Helper()
	sqlExec(t, env, "INSERT INTO board_people (board, user, role) VALUES ('"+id+"', '"+userID(t, env, tok)+"', '"+role+"')"+
		" ON CONFLICT (board, user) DO UPDATE SET role = excluded.role")
}

// info reads GET /api/boards/{id} as tok ("" = signed out).
func info(t *testing.T, env testEnv, id, tok string) (code int, got struct {
	Title, Size   string
	Width, Height int
	Access        space.Access
},
) {
	t.Helper()
	res := request(t, http.MethodGet, env.url+"/api/boards/"+id, "", "session="+tok)
	_ = json.Unmarshal([]byte(res.body), &got)
	return res.code, got
}

func TestBoardInfoOfThePublicBoard(t *testing.T) {
	env := newTestEnv(t, signInOn(t, 1, 0))
	code, got := info(t, env, board.Main, "")
	if code != 200 || got.Title != "pixelnul" || got.Width != 640 || got.Height != 360 || got.Access != (space.Access{See: true}) {
		t.Errorf("signed out = %d %+v", code, got)
	}
	tok := signedIn(t, env, "a", "Pixel")
	if _, got = info(t, env, board.Main, tok); !got.Access.Place || got.Access.Admin {
		t.Errorf("signed in = %+v; want placing", got)
	}
	if code, _ := info(t, env, "nope", ""); code != http.StatusNotFound {
		t.Errorf("unknown board = %d", code)
	}
}

func TestAPrivateBoardShowsOnlyToItsPeople(t *testing.T) {
	env := newTestEnv(t, signInOn(t, 5, time.Hour))
	owner := signedIn(t, env, "a", "Léa")
	id := newBoard(t, env, owner, space.Invited, space.Invited)
	stranger := signedIn(t, env, "b", "Tom")
	for _, path := range []string{"", "/chunks/0/0", "/stats", "/image.png", "/pixels/0/0", "/heat/0/0"} {
		if res := request(t, http.MethodGet, env.url+"/api/boards/"+id+path, ""); res.code != http.StatusUnauthorized {
			t.Errorf("signed out %s = %d; want 401", path, res.code)
		}
		if res := request(t, http.MethodGet, env.url+"/api/boards/"+id+path, "", "session="+stranger); res.code != http.StatusForbidden {
			t.Errorf("stranger %s = %d; want 403", path, res.code)
		}
	}
	if _, err := tryDialPath(env, "/ws/"+id, nil); err == nil || !strings.HasPrefix(err.Error(), "401") {
		t.Errorf("signed out: the WebSocket must be refused: %v", err)
	}
	if code, got := info(t, env, id, owner); code != 200 || got.Access != (space.Access{See: true, Place: true, Admin: true, Own: true}) {
		t.Errorf("owner = %d %+v", code, got)
	}
	setRole(t, env, id, stranger, space.Player)
	if code, got := info(t, env, id, stranger); code != 200 || !got.Access.Place {
		t.Errorf("invited = %d %+v; want a player", code, got)
	}
}

func TestPaintingOnAPrivateBoard(t *testing.T) {
	env := newTestEnv(t, signInOn(t, 5, time.Hour))
	owner := signedIn(t, env, "a", "Léa")
	id := newBoard(t, env, owner, space.Invited, space.Invited)
	tom := signedIn(t, env, "b", "Tom")
	setRole(t, env, id, tom, space.Player)

	conn := dialTo(t, env, "/ws/"+id, tom)
	read(t, conn) // quota
	send(t, conn, `{"x":2,"y":1,"c":5}`)
	read(t, conn) // quota
	if m := read(t, conn); m.T != "b" || m.P[0] != 2 {
		t.Errorf("batch = %+v", m)
	}
	if got := request(t, http.MethodGet, env.url+"/api/boards/"+id+"/pixels/2/1", "", "session="+owner).body; !strings.Contains(got, `"by":"Tom"`) {
		t.Errorf("pixel = %s; want the pseudo", got)
	}
	if info, _ := env.main().Info(context.Background(), 2, 1); info.Changes != 0 {
		t.Error("the public board must not see a private board's pixel")
	}

	// Made a viewer: the next pixel is refused on the open connection.
	setRole(t, env, id, tom, space.Viewer)
	send(t, conn, `{"x":3,"y":1,"c":5}`)
	time.Sleep(50 * time.Millisecond)
	store := board.NewStore(env.s.rdb, id, board.Sizes["S"])
	if info, _ := store.Info(context.Background(), 3, 1); info.Changes != 0 {
		t.Error("a viewer must not paint")
	}
}

func TestDeletingTheAccountLeavesEveryBoard(t *testing.T) {
	env := newTestEnv(t, signInOn(t, 5, time.Hour))
	owner := signedIn(t, env, "a", "Léa")
	id := newBoard(t, env, owner, space.Everyone, space.SignedIn)
	setRole(t, env, id, owner, space.Admin)
	user := userID(t, env, owner)
	if res := request(t, http.MethodDelete, env.url+"/api/me", "", "session="+owner); res.code != http.StatusNoContent {
		t.Fatal(res.code)
	}
	target, _ := env.s.spaces.Board(context.Background(), id)
	if spaceRole, role, _ := env.s.spaces.Roles(context.Background(), &target, user); spaceRole != "" || role != "" {
		t.Errorf("roles after deletion = %q %q", spaceRole, role)
	}
}

func TestASiteBanReachesEveryBoard(t *testing.T) {
	env := newTestEnv(t, signInOn(t, 5, time.Hour))
	owner := signedIn(t, env, "a", "Léa")
	id := newBoard(t, env, owner, space.Everyone, space.SignedIn)
	_ = env.s.accounts.SetBanned(context.Background(), "Léa", true)
	if _, got := info(t, env, id, owner); got.Access != (space.Access{See: true}) {
		t.Errorf("banned owner = %+v; sees only", got.Access)
	}
}

func TestTheMainImageRouteServesThePublicBoard(t *testing.T) {
	env := newTestEnv(t, &Options{Burst: 1})
	res := request(t, http.MethodGet, env.url+"/api/board.png", "")
	if res.code != 200 || !strings.HasPrefix(res.body, "\x89PNG") {
		t.Errorf("board.png = %d", res.code)
	}
}

func TestAPrivateBoardImageIsNotCachedPublicly(t *testing.T) {
	env := newTestEnv(t, signInOn(t, 5, time.Hour))
	owner := signedIn(t, env, "a", "Léa")
	id := newBoard(t, env, owner, space.Invited, space.Invited)
	req, _ := http.NewRequestWithContext(context.Background(), http.MethodGet, env.url+"/api/boards/"+id+"/image.png", http.NoBody)
	req.Header.Set("Cookie", "session="+owner)
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	_ = res.Body.Close()
	if res.StatusCode != http.StatusOK || res.Header.Get("Cache-Control") != "private, max-age=10" {
		t.Errorf("image = %d %q", res.StatusCode, res.Header.Get("Cache-Control"))
	}
}

func TestWithoutSignInEveryoneAnywhere(t *testing.T) {
	env := newTestEnv(t, &Options{Burst: 1})
	if !env.s.mayPlace(context.Background(), board.Main, "") {
		t.Error("sign-in off: anyone paints, as before accounts")
	}
	if env.s.mayPlace(context.Background(), "nope", "") {
		t.Error("an unknown board: nobody paints")
	}
}

func TestLoginComesBackWhereItStarted(t *testing.T) {
	env := newTestEnv(t, signInOn(t, 1, 0))
	login := request(t, http.MethodGet, env.url+"/api/auth/google/login?next="+"%2Fa%2Fb%3Fc%3Dd", "")
	next, state := login.cookie(nextCookie), login.cookie(stateCookie)
	if next == nil || state == nil {
		t.Fatal("cookies missing")
	}
	cb := request(t, http.MethodGet, env.url+"/api/auth/google/callback?code=ok&state="+state.Value, "",
		stateCookie+"="+state.Value, nextCookie+"="+next.Value)
	if cb.code != http.StatusFound || cb.loc != "/a/b?c=d" {
		t.Errorf("callback = %d → %q", cb.code, cb.loc)
	}
	cancelled := request(t, http.MethodGet, env.url+"/api/auth/google/callback?error=access_denied&state="+state.Value, "",
		stateCookie+"="+state.Value, nextCookie+"="+next.Value)
	if cancelled.loc != "/a/b?c=d" {
		t.Errorf("cancelled → %q", cancelled.loc)
	}
}

func TestLocalPath(t *testing.T) {
	for next, want := range map[string]string{
		"/board/abc":           "/board/abc",
		"":                     "/",
		"https://evil.example": "/",
		"//evil.example":       "/",
		"/\\evil.example":      "/",
		"/\t/evil.example":     "/",
	} {
		if got := localPath(next); got != want {
			t.Errorf("localPath(%q) = %q; want %q", next, got, want)
		}
	}
}

func TestPixelOfAPainterWithoutAPseudoThere(t *testing.T) {
	env := newTestEnv(t, signInOn(t, 5, time.Hour))
	_ = env.main().Paint(context.Background(), board.Pixel{C: 3}, 1, "gone")
	if got := request(t, http.MethodGet, env.url+"/api/boards/main/pixels/0/0", "").body; !strings.Contains(got, `"by":null`) {
		t.Errorf("pixel = %s; want no pseudo", got)
	}
}

func TestTheWebSocketOfAnUnknownBoard(t *testing.T) {
	env := newTestEnv(t, signInOn(t, 5, time.Hour))
	if _, err := tryDialPath(env, "/ws/nope", nil); err == nil || !strings.HasPrefix(err.Error(), "404") {
		t.Errorf("unknown board: %v; want 404", err)
	}
}
