package server

import (
	"context"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/LeoPenaguin/pixelnul/server/internal/board"
	"github.com/LeoPenaguin/pixelnul/server/internal/space"
)

// Storage failures in the middle of a request: the answer is a 500, never a half-done change shown as done.

// failOn makes every statement of a kind on a table fail.
func failOn(t *testing.T, env testEnv, event, table string) {
	t.Helper()
	sqlExec(t, env, "CREATE TRIGGER fail_"+strings.ToLower(event)+"_"+table+" BEFORE "+event+" ON "+table+
		" BEGIN SELECT RAISE(ABORT, 'refused'); END")
}

// wantStorageError checks that a request answers 500.
func wantStorageError(t *testing.T, env testEnv, method, path, tok string) {
	t.Helper()
	if res := request(t, method, env.url+path, "", "session="+tok); res.code != http.StatusInternalServerError {
		t.Errorf("%s %s = %d %s; want 500", method, path, res.code, res.body)
	}
}

func TestBoardRoutesWithTheDatabaseDown(t *testing.T) {
	env := newTestEnv(t, signInOn(t, 5, time.Hour))
	_ = env.s.spaces.Close()
	wantStorageError(t, env, http.MethodGet, "/api/boards/main", "")
	if _, err := tryDial(env, nil); err == nil {
		t.Error("the WebSocket needs the board")
	}
	if err := env.s.archive(context.Background()); err == nil {
		t.Error("archive: want an error")
	}
}

func TestRolesUnreadable(t *testing.T) {
	env := newTestEnv(t, signInOn(t, 5, time.Hour))
	owner := signedIn(t, env, "a", "Léa")
	id := newBoard(t, env, owner, space.Everyone, space.Invited)
	sqlExec(t, env, "ALTER TABLE space_roles RENAME TO space_roles_gone")
	wantStorageError(t, env, http.MethodGet, "/api/boards/"+id, owner)
	if _, err := tryDialPath(env, "/ws/"+id, nil); err != nil {
		t.Error("signed out, the WebSocket reads no role:", err)
	}
	c, err := tryDialPath(env, "/ws/"+id, sessionHeader(owner))
	if err == nil {
		_ = c.CloseNow()
		t.Error("signed in, the WebSocket needs the roles")
	}
}

func TestHeatAndPixelsWithRedisFailing(t *testing.T) {
	env := newTestEnv(t, signInOn(t, 5, time.Hour))
	_ = env.main().Paint(context.Background(), board.Pixel{C: 3}, 1, "u1")
	_ = env.mr.Set("user:u1", "not a hash")
	wantStorageError(t, env, http.MethodGet, "/api/boards/main/pixels/0/0", "")
	env.mr.Close()
	wantStorageError(t, env, http.MethodGet, "/api/boards/main/heat/0/0", "")
}

func TestDeletingTheAccountWithTheDatabaseFailing(t *testing.T) {
	env := newTestEnv(t, signInOn(t, 5, time.Hour))
	owner := signedIn(t, env, "a", "Léa")
	newBoard(t, env, owner, space.Everyone, space.SignedIn)
	failOn(t, env, "DELETE", "space_roles")
	wantStorageError(t, env, http.MethodDelete, "/api/me", owner)
}
