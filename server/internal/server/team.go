package server

import (
	"net/http"
	"slices"
	"strings"

	"github.com/LeoPenaguin/pixelnul/server/internal/space"
)

// A board's owners name its people and choose who sees it and who places pixels on it.

// givenRoles are the roles an owner gives by pseudo; "" takes the role back. A ban goes through ban.
var givenRoles = []string{space.Admin, space.Player, space.Viewer, ""}

// person is someone with a role on a board, as its owners see them.
type person struct {
	Pseudo string `json:"pseudo"`
	Role   string `json:"role"`
}

// people lists the board's people with a role, by pseudo; deleted accounts left out.
func (s *Server) people(w http.ResponseWriter, r *http.Request, visit *boardVisit) {
	list, err := s.spaces.People(r.Context(), visit.board.ID)
	if err != nil {
		storeError(w)
		return
	}
	ids := make([]string, len(list))
	for i, p := range list {
		ids[i] = p.User
	}
	pseudos, err := s.accounts.Pseudos(r.Context(), ids)
	if err != nil {
		storeError(w)
		return
	}
	out := []person{}
	for i, p := range list {
		if pseudos[i] != "" {
			out = append(out, person{pseudos[i], p.Role})
		}
	}
	slices.SortFunc(out, func(a, b person) int { return strings.Compare(strings.ToLower(a.Pseudo), strings.ToLower(b.Pseudo)) })
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, out)
}

// setRole gives the account with a pseudo a role on the board, or takes it back: {"pseudo", "role"}, role
// "admin" (administrateur), "player" (joueur), "viewer" (spectateur) or "".
func (s *Server) setRole(w http.ResponseWriter, r *http.Request, visit *boardVisit) {
	var body struct{ Pseudo, Role string }
	if !readJSON(w, r, 1024, &body) {
		return
	}
	if !slices.Contains(givenRoles, body.Role) {
		http.Error(w, "bad role", http.StatusBadRequest)
		return
	}
	user, err := s.accounts.UserByPseudo(r.Context(), strings.TrimSpace(body.Pseudo))
	if accountError(w, err) {
		return
	}
	if err := s.spaces.SetRole(r.Context(), visit.board.ID, user, body.Role); err != nil {
		storeError(w)
		return
	}
	visit.live.hub.endAll()
	w.WriteHeader(http.StatusNoContent)
}

// setAccess saves who may see the board and who may place pixels on it: {"see", "place"}. Read again on every
// request and every pixel; open connections are closed, so that who sees it is checked again.
func (s *Server) setAccess(w http.ResponseWriter, r *http.Request, visit *boardVisit) {
	var body struct{ See, Place string }
	if !readJSON(w, r, 1024, &body) {
		return
	}
	if !slices.Contains([]string{space.Everyone, space.SignedIn, space.Invited}, body.See) ||
		!slices.Contains([]string{space.SignedIn, space.Invited, space.Team}, body.Place) {
		http.Error(w, "bad settings", http.StatusBadRequest)
		return
	}
	if err := s.spaces.SetAccess(r.Context(), visit.board.ID, body.See, body.Place); err != nil {
		storeError(w)
		return
	}
	visit.live.hub.endAll()
	w.WriteHeader(http.StatusNoContent)
}
