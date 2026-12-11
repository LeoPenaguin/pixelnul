package server

import (
	"context"
	"errors"
	"net/http"
	"testing"
	"time"

	"github.com/coder/websocket"

	"github.com/LeoPenaguin/pixelnul/server/internal/board"
	"github.com/LeoPenaguin/pixelnul/server/internal/space"
)

func TestTheOwnerNamesAnAdministrator(t *testing.T) {
	env, owner, kevin := adminEnv(t)
	people := env.url + "/api/boards/main/people"
	if res := request(t, http.MethodPost, people, `{"pseudo":" kevin ","role":"admin"}`, "session="+owner); res.code != http.StatusNoContent {
		t.Fatalf("name = %d %s", res.code, res.body)
	}
	if _, got := info(t, env, board.Main, kevin); got.Access != (space.Access{See: true, Place: true, Admin: true}) {
		t.Errorf("administrator = %+v; moderates, does not own", got.Access)
	}
	if res := request(t, http.MethodGet, people, "", "session="+owner); res.code != 200 || res.body != `[{"pseudo":"Kevin","role":"admin"}]`+"\n" {
		t.Errorf("people = %d %s", res.code, res.body)
	}
	if res := request(t, http.MethodPost, env.url+"/api/boards/main/fill", `{"x0":0,"y0":0,"x1":0,"y1":0,"c":1}`, "session="+kevin); res.code != http.StatusNoContent {
		t.Errorf("fill by the administrator = %d", res.code)
	}
	for _, route := range []struct{ method, path, body string }{
		{http.MethodGet, "/people", ""},
		{http.MethodPost, "/people", `{"pseudo":"Kevin","role":""}`},
		{http.MethodPatch, "", `{"see":"invited","place":"team"}`},
	} {
		if res := request(t, route.method, env.url+"/api/boards/main"+route.path, route.body, "session="+kevin); res.code != http.StatusForbidden {
			t.Errorf("%s %s by the administrator = %d; want 403", route.method, route.path, res.code)
		}
	}
	_ = request(t, http.MethodPost, people, `{"pseudo":"Kevin","role":""}`, "session="+owner)
	if _, got := info(t, env, board.Main, kevin); got.Access.Admin {
		t.Error("the role taken back: no moderation")
	}
}

func TestRoleRefusals(t *testing.T) {
	env, owner, _ := adminEnv(t)
	for body, want := range map[string]int{
		`{"pseudo":"Kevin","role":"banned"}`:   http.StatusBadRequest, // a ban goes through /ban
		`{"pseudo":"Personne","role":"admin"}`: http.StatusNotFound,
		`pas du json`:                          http.StatusBadRequest,
	} {
		if res := request(t, http.MethodPost, env.url+"/api/boards/main/people", body, "session="+owner); res.code != want {
			t.Errorf("%s = %d; want %d", body, res.code, want)
		}
	}
}

func TestPeopleLeaveOutDeletedAccounts(t *testing.T) {
	env, owner, _ := adminEnv(t)
	sqlExec(t, env, "INSERT INTO board_people (board, user, role) VALUES ('main', 'gone', 'viewer')")
	_ = request(t, http.MethodPost, env.url+"/api/boards/main/people", `{"pseudo":"Kevin","role":"player"}`, "session="+owner)
	_ = request(t, http.MethodPost, env.url+"/api/boards/main/people", `{"pseudo":"Chef","role":"admin"}`, "session="+owner)
	res := request(t, http.MethodGet, env.url+"/api/boards/main/people", "", "session="+owner)
	if res.body != `[{"pseudo":"Chef","role":"admin"},{"pseudo":"Kevin","role":"player"}]`+"\n" {
		t.Errorf("people = %s", res.body)
	}
}

func TestTheOwnerMakesThePublicBoardPrivate(t *testing.T) {
	env, owner, kevin := adminEnv(t)
	url := env.url + "/api/boards/main"
	if res := request(t, http.MethodPatch, url, `{"see":"invited","place":"invited"}`, "session="+owner); res.code != http.StatusNoContent {
		t.Fatalf("settings = %d %s", res.code, res.body)
	}
	if code, _ := info(t, env, board.Main, ""); code != http.StatusUnauthorized {
		t.Errorf("signed out = %d; want 401", code)
	}
	if code, _ := info(t, env, board.Main, kevin); code != http.StatusForbidden {
		t.Errorf("not invited = %d; want 403", code)
	}
	_ = request(t, http.MethodPost, url+"/people", `{"pseudo":"Kevin","role":"viewer"}`, "session="+owner)
	if code, got := info(t, env, board.Main, kevin); code != 200 || got.Access.Place {
		t.Errorf("viewer = %d %+v; sees, does not place", code, got.Access)
	}
	if env.s.mayPlace(context.Background(), board.Main, userID(t, env, kevin)) {
		t.Error("a viewer must not paint")
	}
	for _, body := range []string{`{"see":"nope","place":"team"}`, `{"see":"everyone","place":"everyone"}`, `pas du json`} {
		if res := request(t, http.MethodPatch, url, body, "session="+owner); res.code != http.StatusBadRequest {
			t.Errorf("%s = %d; want 400", body, res.code)
		}
	}
}

func TestChangingAccessOrRolesEndsTheConnections(t *testing.T) {
	env, owner, _ := adminEnv(t)
	url := env.url + "/api/boards/main"
	closed := func(conn *websocket.Conn, why string) {
		t.Helper()
		ctx, cancel := context.WithTimeout(context.Background(), time.Second)
		defer cancel()
		for { // skips what came before (a quota)
			if _, _, err := conn.Read(ctx); err != nil {
				if errors.Is(err, context.DeadlineExceeded) {
					t.Errorf("%s: the connection stays open", why)
				}
				return
			}
		}
	}
	viewer := dial(t, env)
	_ = request(t, http.MethodPost, url+"/people", `{"pseudo":"Kevin","role":"viewer"}`, "session="+owner)
	closed(viewer, "a role given")
	viewer = dial(t, env)
	_ = request(t, http.MethodPatch, url, `{"see":"invited","place":"invited"}`, "session="+owner)
	closed(viewer, "the access changed")
	if _, err := tryDial(env, nil); err == nil {
		t.Error("signed out, the private board must refuse the connection")
	}
}

func TestTeamRoutesWithStorageFailing(t *testing.T) {
	env, owner, _ := adminEnv(t)
	people := env.url + "/api/boards/main/people"
	failOn(t, env, "INSERT", "board_people")
	if res := request(t, http.MethodPost, people, `{"pseudo":"Kevin","role":"admin"}`, "session="+owner); res.code != http.StatusInternalServerError {
		t.Errorf("role not saved = %d", res.code)
	}
	failOn(t, env, "UPDATE", "boards")
	if res := request(t, http.MethodPatch, env.url+"/api/boards/main", `{"see":"everyone","place":"team"}`, "session="+owner); res.code != http.StatusInternalServerError {
		t.Errorf("settings not saved = %d", res.code)
	}
	sqlExec(t, env, "DROP TRIGGER fail_insert_board_people", "INSERT INTO board_people (board, user, role) VALUES ('main', 'broken', 'viewer')")
	_ = env.mr.Set("user:broken", "not a hash")
	wantStorageError(t, env, http.MethodGet, "/api/boards/main/people", owner)
	// A NULL user cannot be read into a string: a table without the NOT NULL stands in for the real one.
	sqlExec(t, env, "ALTER TABLE board_people RENAME TO board_people_real",
		"CREATE TABLE board_people (board, user, role, pseudo, pkey)",
		"INSERT INTO board_people VALUES ('main', NULL, 'admin', '', NULL)")
	wantStorageError(t, env, http.MethodGet, "/api/boards/main/people", owner)
}
