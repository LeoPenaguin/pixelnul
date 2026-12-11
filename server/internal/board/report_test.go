package board

import (
	"context"
	"errors"
	"strconv"
	"testing"
)

func TestReportsAreListedNewestFirstUntilDismissed(t *testing.T) {
	store, _ := newTestStore(t)
	ctx := context.Background()
	for i, id := range []string{"a", "b", "c"} {
		if err := store.AddReport(ctx, &Report{ID: id, Reason: "hate", At: int64(i)}); err != nil {
			t.Fatal(err)
		}
	}
	if err := store.DeleteReport(ctx, "b"); err != nil {
		t.Fatal(err)
	}
	got, err := store.Reports(ctx)
	if err != nil || len(got) != 2 || got[0].ID != "c" || got[1].ID != "a" {
		t.Errorf("reports = %+v, %v; want c then a", got, err)
	}
}

func TestReportsAreCapped(t *testing.T) {
	s, _ := newTestStore(t)
	ctx := context.Background()
	for i := range MaxReports {
		_ = s.AddReport(ctx, &Report{ID: strconv.Itoa(i)})
	}
	if err := s.AddReport(ctx, &Report{ID: "one more"}); !errors.Is(err, ErrTooManyReports) {
		t.Errorf("err = %v; want ErrTooManyReports", err)
	}
}

func TestReportsRedisErrors(t *testing.T) {
	store, mini := newTestStore(t)
	ctx := context.Background()
	_ = mini.Set(key(reportsKey), "not a hash")
	if err := store.AddReport(ctx, &Report{ID: "a"}); err == nil {
		t.Error("AddReport: want an error")
	}
	if _, err := store.Reports(ctx); err == nil {
		t.Error("Reports: want an error")
	}
	if err := store.DeleteReport(ctx, "a"); err == nil {
		t.Error("DeleteReport: want an error")
	}
	mini.Del(key(reportsKey))
	mini.HSet(key(reportsKey), "a", "not json")
	if _, err := store.Reports(ctx); err == nil {
		t.Error("Reports of a corrupt report: want an error")
	}
}
