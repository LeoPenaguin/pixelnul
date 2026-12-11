package server

import (
	"testing"
	"time"

	"golang.org/x/time/rate"
)

func TestQuotas(t *testing.T) {
	limiter := newQuotas(3, rate.Every(time.Hour))
	for i := range 3 {
		if !limiter.allow("a") {
			t.Fatalf("pixel %d refused with a quota of 3", i+1)
		}
	}
	if limiter.allow("a") {
		t.Error("4th pixel accepted")
	}
	if !limiter.allow("b") {
		t.Error("the quota must be per key")
	}

	limiter = newQuotas(1, rate.Inf)
	for range 100 {
		if !limiter.allow("a") {
			t.Fatal("an infinite refill must be unlimited")
		}
	}
}

func TestForgetFull(t *testing.T) {
	limiter := newQuotas(2, rate.Every(time.Hour))
	limiter.m["plein"] = rate.NewLimiter(limiter.every, limiter.burst)
	limiter.allow("entame")
	limiter.forgetFull()
	if _, ok := limiter.m["plein"]; ok {
		t.Error("a full bucket must be forgotten")
	}
	if _, ok := limiter.m["entame"]; !ok {
		t.Error("a partly used bucket is kept, otherwise disconnecting would refill it")
	}
}

func TestConnLimit(t *testing.T) {
	c := newConnLimit(2)
	if c.connected("a") {
		t.Error("nobody is connected at first")
	}
	first, second, third := c.acquire("a"), c.acquire("a"), c.acquire("a")
	if !first || !second || third {
		t.Error("at most 2 connections per IP")
	}
	if !c.acquire("b") {
		t.Error("the limit must be per IP")
	}
	c.release("a")
	if !c.connected("a") {
		t.Error("one connection left: still connected")
	}
	c.release("a")
	if c.connected("a") || len(c.n) != 1 {
		t.Error("no connection left: the IP must be forgotten")
	}
}
