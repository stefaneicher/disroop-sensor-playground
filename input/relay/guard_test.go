package main

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/coder/websocket"
)

func refused(t *testing.T, url string) {
	t.Helper()
	c, res, err := websocket.Dial(ctxT(t), url, nil)
	if err == nil {
		_ = c.CloseNow()
		t.Fatalf("%s was let in", url)
	}
	if res == nil || res.StatusCode != http.StatusTooManyRequests {
		t.Fatalf("refused with %v, want 429", err)
	}
}

func TestOneAddressCannotTakeAllPlaces(t *testing.T) {
	r, url := start(t, func(l *Limits) { l.PerIP = 2 })
	a := dial(t, url+"/api/room")
	dial(t, url+"/api/room")
	refused(t, url+"/api/room")
	_ = a.Close(websocket.StatusNormalClosure, "")
	for i := 0; ; i++ { // the place is free again
		r.guard.mu.Lock()
		n := r.guard.conns
		r.guard.mu.Unlock()
		if n == 1 {
			break
		}
		if i > 200 {
			t.Fatalf("still %d connections", n)
		}
		time.Sleep(10 * time.Millisecond)
	}
	dial(t, url+"/api/room")
}

func TestAllConnectionsAreLimited(t *testing.T) {
	_, url := start(t, func(l *Limits) { l.Conns = 1 })
	dial(t, url+"/api/room")
	refused(t, url+"/api/room")
}

func TestTooManyNewConnections(t *testing.T) {
	_, url := start(t, func(l *Limits) { l.Opens = 3 })
	for range 3 {
		_ = dial(t, url+"/api/room").CloseNow()
	}
	refused(t, url+"/api/room")
}

func TestGuessingCodesEnds(t *testing.T) {
	_, url := start(t, func(l *Limits) { l.Misses = 3 })
	for range 3 {
		closed(t, dial(t, url+"/api/pad?code=0000"), closeNoRoom)
	}
	refused(t, url+"/api/pad?code=0000")
}

func TestTrafficOfADay(t *testing.T) {
	r, url := start(t, func(l *Limits) { l.DayBytes = 300 })
	r.guard.spend(300)
	refused(t, url+"/api/room")
	r.guard.mu.Lock()
	r.guard.day = time.Now().Add(-25 * time.Hour)
	r.guard.mu.Unlock()
	dial(t, url+"/api/room") // the next day
}

func TestTooManyBytes(t *testing.T) {
	_, url := start(t, func(l *Limits) { l.Bytes = 2000 })
	c := dial(t, url+"/api/room")
	big := `{"x":"` + strings.Repeat("a", 900) + `"}`
	for range 3 {
		write(t, c, big)
	}
	closed(t, c, closeTooMuch)
}

func TestClientAddress(t *testing.T) {
	for _, c := range []struct {
		proxy                     bool
		remote, forwarded, wanted string
	}{
		{false, "10.0.0.1:5", "1.2.3.4", "10.0.0.1"},
		{true, "169.254.1.1:5", "6.6.6.6, 1.2.3.4", "1.2.3.4"}, // the first one is the visitor's invention
		{true, "169.254.1.1:5", "2001:db8:1:2:3:4:5:6", "2001:db8:1:2::/64"},
		{true, "169.254.1.1:5", "nonsense", "?"},
		{true, "169.254.1.1:5", "", "169.254.1.1"},
	} {
		r := NewRelay(nil, Limits{Proxy: c.proxy})
		req := httptest.NewRequest(http.MethodGet, "/", nil)
		req.RemoteAddr = c.remote
		if c.forwarded != "" {
			req.Header.Set("X-Forwarded-For", c.forwarded)
		}
		if got := r.client(req); got != c.wanted {
			t.Errorf("%+v: got %s", c, got)
		}
	}
}

func TestForgetsAddresses(t *testing.T) {
	g := newGuard(defaultLimits)
	if !g.enter("a") {
		t.Fatal("refused")
	}
	g.sweep(time.Now().Add(time.Hour))
	if len(g.visitors) != 1 {
		t.Fatal("forgot a connected address")
	}
	g.leave("a")
	g.sweep(time.Now().Add(2 * time.Hour))
	if len(g.visitors) != 0 {
		t.Fatal("keeps an address that is gone")
	}
}
