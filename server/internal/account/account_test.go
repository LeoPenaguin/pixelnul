package account

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/alicebob/miniredis/v2"
	"github.com/redis/go-redis/v9"
)

var (
	ctx   = context.Background()
	epoch = time.UnixMilli(42)
)

func newTestStore(t *testing.T) (*Store, *miniredis.Miniredis) {
	t.Helper()
	mr := miniredis.RunT(t)
	return NewStore(redis.NewClient(&redis.Options{Addr: mr.Addr(), MaxRetries: -1})), mr
}

func signIn(t *testing.T, store *Store, sub string) (string, User) {
	t.Helper()
	tok, err := store.SignIn(ctx, "google", sub, time.UnixMilli(42))
	if err != nil {
		t.Fatal(err)
	}
	u, ok, err := store.SessionUser(ctx, tok)
	if !ok || err != nil || u.Provider != "google" {
		t.Fatal(ok, err, u.Provider)
	}
	return tok, u
}

func TestSignInCreatesTheUserOnce(t *testing.T) {
	store, mini := newTestStore(t)
	tok1, first := signIn(t, store, "g1")
	tok2, u2 := signIn(t, store, "g1")
	if first.ID != u2.ID || tok1 == tok2 || first.Pseudo != "" {
		t.Errorf("same Google account: %+v, %+v; want one user, two sessions", first, u2)
	}
	if mini.HGet("user:"+first.ID, "google") != "g1" || mini.HGet("user:"+first.ID, "created") != "42" {
		t.Error("the user must remember its Google account and creation time")
	}
	if ttl := mini.TTL(sessionKey(tok1)); ttl != SessionTTL {
		t.Errorf("session TTL = %v", ttl)
	}
	if _, u3 := signIn(t, store, "g2"); u3.ID == first.ID {
		t.Error("another Google account must be another user")
	}
}

func TestSignInKeepsProvidersApart(t *testing.T) {
	store, mini := newTestStore(t)
	_, user := signIn(t, store, "1")
	tok, err := store.SignIn(ctx, "discord", "1", time.UnixMilli(42))
	if err != nil {
		t.Fatal(err)
	}
	d, _, _ := store.SessionUser(ctx, tok)
	if d.ID == user.ID || mini.HGet("user:"+d.ID, "discord") != "1" {
		t.Errorf("the same id at Discord and Google must be two users: %+v, %+v", d, user)
	}
	if err := store.Delete(ctx, tok); err != nil || mini.Exists("discord:1") || !mini.Exists("google:1") {
		t.Errorf("deleting the Discord account frees its key only: %v", err)
	}
}

func TestSessionUserUnknown(t *testing.T) {
	s, mr := newTestStore(t)
	if _, ok, err := s.SessionUser(ctx, "nope"); ok || err != nil {
		t.Errorf("unknown session: %v, %v", ok, err)
	}
	_ = mr.Set(sessionKey("orphan"), "gone")
	if _, ok, err := s.SessionUser(ctx, "orphan"); ok || err != nil {
		t.Errorf("session of a deleted user: %v, %v", ok, err)
	}
}

func TestEndSession(t *testing.T) {
	s, _ := newTestStore(t)
	tok, _ := signIn(t, s, "g1")
	if err := s.EndSession(ctx, tok); err != nil {
		t.Fatal(err)
	}
	if _, ok, _ := s.SessionUser(ctx, tok); ok {
		t.Error("signed out: the session must be gone")
	}
}

func TestSetPseudo(t *testing.T) {
	store, mini := newTestStore(t)
	tokA, userA := signIn(t, store, "a")
	tokB, _ := signIn(t, store, "b")
	if err := store.SetPseudo(ctx, tokA, "Élodie42", epoch); err != nil {
		t.Fatal(err)
	}
	if u, _, _ := store.SessionUser(ctx, tokA); u.Pseudo != "Élodie42" {
		t.Errorf("pseudo = %q", u.Pseudo)
	}
	for _, p := range []string{"élodie42", "ELODIE42"} {
		if err := store.SetPseudo(ctx, tokB, p, epoch); !errors.Is(err, ErrPseudoTaken) {
			t.Errorf("%q, a look-alike: %v; want taken", p, err)
		}
	}
	if err := store.SetPseudo(ctx, tokA, "Élodie42", epoch); err != nil {
		t.Errorf("saving the same pseudo again: %v", err)
	}
	if err := store.SetPseudo(ctx, tokA, "ÉLODIE42", epoch); !errors.Is(err, ErrPseudoTooSoon) {
		t.Errorf("a change of case counts too: %v; want ErrPseudoTooSoon", err)
	}
	later := epoch.Add(PseudoCooldown)
	if err := store.SetPseudo(ctx, tokA, "Pixel", later); err != nil {
		t.Fatal(err)
	}
	if mini.Exists("pseudo:elodie42") {
		t.Error("the previous pseudo must be freed")
	}
	if err := store.SetPseudo(ctx, tokB, "élodie42", epoch); err != nil {
		t.Errorf("a freed pseudo can be taken: %v", err)
	}
	if got, _ := mini.Get("pseudo:pixel"); got != userA.ID {
		t.Errorf("pseudo:pixel = %q", got)
	}
}

func TestSetPseudoOncePerCooldown(t *testing.T) {
	store, _ := newTestStore(t)
	tok, _ := signIn(t, store, "a")
	_ = store.SetPseudo(ctx, tok, "42Minou", epoch) // a digit first is fine
	if err := store.SetPseudo(ctx, tok, "Pixel", epoch.Add(PseudoCooldown-time.Millisecond)); !errors.Is(err, ErrPseudoTooSoon) {
		t.Errorf("too soon: %v; want ErrPseudoTooSoon", err)
	}
	if err := store.SetPseudo(ctx, tok, "Pixel", epoch.Add(PseudoCooldown)); err != nil {
		t.Errorf("after the cooldown: %v", err)
	}
}

func TestSetPseudoRefusals(t *testing.T) {
	store, mini := newTestStore(t)
	tok, _ := signIn(t, store, "a")
	for _, p := range []string{"ab", "un pseudo", "abcdefghijklmnopqrstu", "<b>", "", "-leo", "Lеo", "Le\u0301o", "l.e_o", "a-b"} {
		if err := store.SetPseudo(ctx, tok, p, epoch); !errors.Is(err, ErrPseudoInvalid) {
			t.Errorf("%q: %v; want invalid", p, err)
		}
	}
	for _, p := range []string{"Admin", "Modo", "Modérateur"} {
		if err := store.SetPseudo(ctx, tok, p, epoch); !errors.Is(err, ErrPseudoTaken) {
			t.Errorf("%q, reserved: %v; want taken", p, err)
		}
	}
	if err := store.SetPseudo(ctx, "nope", "Pixel", epoch); !errors.Is(err, ErrNoSession) {
		t.Errorf("without a session: %v", err)
	}
	_ = store.SetPseudo(ctx, tok, "Minou", epoch)
	_ = store.SetBanned(ctx, "minou", true)
	if err := store.SetPseudo(ctx, tok, "Pixel", epoch.Add(PseudoCooldown)); !errors.Is(err, ErrBanned) {
		t.Errorf("banned: %v; want ErrBanned", err)
	}
	mini.Close()
	if err := store.SetPseudo(ctx, tok, "Pixel", epoch); err == nil {
		t.Error("Redis down: an error was expected")
	}
}

func TestDelete(t *testing.T) {
	store, mini := newTestStore(t)
	tok, user := signIn(t, store, "a")
	other, _ := signIn(t, store, "a") // a second device
	_ = store.SetPseudo(ctx, tok, "Pixel", epoch)
	if err := store.Delete(ctx, tok); err != nil {
		t.Fatal(err)
	}
	for _, k := range []string{"user:" + user.ID, "google:a", "pseudo:pixel", sessionKey(tok)} {
		if mini.Exists(k) {
			t.Errorf("%s must be deleted", k)
		}
	}
	if _, ok, _ := store.SessionUser(ctx, other); ok {
		t.Error("the other sessions must stop working")
	}
	if err := store.Delete(ctx, tok); !errors.Is(err, ErrNoSession) {
		t.Errorf("deleting twice: %v", err)
	}
	if _, u2 := signIn(t, store, "a"); u2.ID == user.ID {
		t.Error("signing in again after deletion starts a new account")
	}
	tok3, _ := signIn(t, store, "b") // never chose a pseudo
	if err := store.Delete(ctx, tok3); err != nil {
		t.Error(err)
	}
}

func TestRedisDown(t *testing.T) {
	s, mr := newTestStore(t)
	mr.Close()
	if _, err := s.SignIn(ctx, "google", "a", time.Now()); err == nil {
		t.Error("SignIn: an error was expected")
	}
	if _, _, err := s.SessionUser(ctx, "t"); err == nil {
		t.Error("SessionUser: an error was expected")
	}
}

func TestPseudos(t *testing.T) {
	store, mini := newTestStore(t)
	tok, u := signIn(t, store, "a")
	_ = store.SetPseudo(ctx, tok, "Minou", epoch)
	_, noPseudo := signIn(t, store, "b")
	got, err := store.Pseudos(ctx, []string{u.ID, noPseudo.ID, "deleted", ""})
	if err != nil || len(got) != 4 || got[0] != "Minou" || got[1] != "" || got[2] != "" || got[3] != "" {
		t.Errorf("pseudos = %q, %v", got, err)
	}
	_ = mini.Set("user:broken", "not a hash")
	if _, err := store.Pseudos(ctx, []string{"broken"}); err == nil {
		t.Error("a Redis error must be returned")
	}
}

func TestUserByPseudo(t *testing.T) {
	store, mini := newTestStore(t)
	tok, u := signIn(t, store, "a")
	_ = store.SetPseudo(ctx, tok, "Léo", epoch)
	if id, err := store.UserByPseudo(ctx, "LEO"); err != nil || id != u.ID {
		t.Errorf("by a look-alike = %q, %v", id, err)
	}
	if _, err := store.UserByPseudo(ctx, "Personne"); !errors.Is(err, ErrNoPseudo) {
		t.Errorf("unknown = %v", err)
	}
	mini.Close()
	if _, err := store.UserByPseudo(ctx, "Léo"); err == nil || errors.Is(err, ErrNoPseudo) {
		t.Errorf("Redis down = %v", err)
	}
}

func TestSetBanned(t *testing.T) {
	store, _ := newTestStore(t)
	tok, user := signIn(t, store, "a")
	_ = store.SetPseudo(ctx, tok, "Minou", epoch)
	if err := store.SetBanned(ctx, "MINOU", true); err != nil {
		t.Fatal(err)
	}
	if b, _, _ := store.SessionUser(ctx, tok); !b.Banned || allowed(store, user.ID) {
		t.Error("the owner of the pseudo, any case, must be banned")
	}
	if err := store.SetBanned(ctx, "Minou", false); err != nil {
		t.Fatal(err)
	}
	if b, _, _ := store.SessionUser(ctx, tok); b.Banned || !allowed(store, user.ID) {
		t.Error("the ban must be lifted")
	}
	if err := store.SetBanned(ctx, "personne", true); !errors.Is(err, ErrNoPseudo) {
		t.Errorf("unknown pseudo: %v; want ErrNoPseudo", err)
	}
}

func TestBanOutlivesTheAccount(t *testing.T) {
	store, _ := newTestStore(t)
	tok, _ := signIn(t, store, "a")
	_ = store.SetPseudo(ctx, tok, "Minou", epoch)
	_ = store.SetBanned(ctx, "Minou", true)
	_ = store.Delete(ctx, tok)
	tok, u := signIn(t, store, "a") // same Google account, new user
	if !u.Banned {
		t.Fatal("an account deleted while banned must come back banned")
	}
	_, other := signIn(t, store, "b")
	if other.Banned {
		t.Error("another Google account must not be banned")
	}
	_ = store.SetPseudo(ctx, tok, "Minou2", epoch)
	_ = store.SetBanned(ctx, "Minou2", false)
	_ = store.Delete(ctx, tok)
	if _, u := signIn(t, store, "a"); u.Banned {
		t.Error("once the ban is lifted, a new account must not be banned")
	}
}

func allowed(store *Store, id string) bool {
	_, ok := store.Allowed(ctx, id)
	return ok
}

func TestAllowed(t *testing.T) {
	store, mini := newTestStore(t)
	tok, user := signIn(t, store, "a")
	if pseudo, ok := store.Allowed(ctx, user.ID); !ok || pseudo != "" {
		t.Errorf("without a pseudo: %q, %v; want allowed, no pseudo", pseudo, ok)
	}
	_ = store.SetPseudo(ctx, tok, "Minou", epoch)
	if pseudo, ok := store.Allowed(ctx, user.ID); !ok || pseudo != "Minou" {
		t.Errorf("with a pseudo: %q, %v", pseudo, ok)
	}
	_ = store.Delete(ctx, tok)
	if allowed(store, user.ID) {
		t.Error("a deleted account must stop painting at once")
	}
	mini.Close()
	if allowed(store, "x") {
		t.Error("Redis down: no painting")
	}
}

func TestCheckPseudo(t *testing.T) {
	if key, err := CheckPseudo("Léo"); err != nil || key != "leo" {
		t.Errorf("Léo = %q, %v", key, err)
	}
	if _, err := CheckPseudo("a"); !errors.Is(err, ErrPseudoInvalid) {
		t.Errorf("too short: %v", err)
	}
	if _, err := CheckPseudo("Modérateur"); !errors.Is(err, ErrPseudoTaken) {
		t.Errorf("reserved: %v", err)
	}
}

func TestSessionTokenIsNotStored(t *testing.T) {
	s, mr := newTestStore(t)
	tok, _ := signIn(t, s, "a")
	if mr.Exists("session:"+tok) || !mr.Exists(sessionKey(tok)) {
		t.Error("only the hash of a session token may be kept in Redis")
	}
}
