package main

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/coder/websocket"
)

func start(t *testing.T, change func(*Limits)) (*Relay, string) {
	t.Helper()
	lim := defaultLimits
	if change != nil {
		change(&lim)
	}
	r := NewRelay([]string{"play.example"}, lim)
	mux := http.NewServeMux()
	r.register(mux)
	srv := httptest.NewServer(mux)
	t.Cleanup(srv.Close)
	return r, "ws" + strings.TrimPrefix(srv.URL, "http")
}

func ctxT(t *testing.T) context.Context {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	t.Cleanup(cancel)
	return ctx
}

func dial(t *testing.T, url string) *websocket.Conn {
	t.Helper()
	c, _, err := websocket.Dial(ctxT(t), url, nil)
	if err != nil {
		t.Fatalf("dial %s: %v", url, err)
	}
	t.Cleanup(func() { _ = c.CloseNow() })
	return c
}

func read(t *testing.T, c *websocket.Conn) map[string]any {
	t.Helper()
	_, b, err := c.Read(ctxT(t))
	if err != nil {
		t.Fatalf("read: %v", err)
	}
	m := map[string]any{}
	if err := json.Unmarshal(b, &m); err != nil {
		t.Fatalf("%s: %v", b, err)
	}
	return m
}

func write(t *testing.T, c *websocket.Conn, s string) {
	t.Helper()
	if err := c.Write(ctxT(t), websocket.MessageText, []byte(s)); err != nil {
		t.Fatalf("write: %v", err)
	}
}

func closed(t *testing.T, c *websocket.Conn, want websocket.StatusCode) {
	t.Helper()
	for {
		if _, _, err := c.Read(ctxT(t)); err != nil {
			if got := websocket.CloseStatus(err); got != want {
				t.Fatalf("closed with %v (%v), want %v", got, err, want)
			}
			return
		}
	}
}

func openRoom(t *testing.T, base string) (*websocket.Conn, string, string) {
	t.Helper()
	s := dial(t, base+"/api/room")
	m := read(t, s)
	code, _ := m["code"].(string)
	key, _ := m["key"].(string)
	if m["type"] != "room" || len(code) != codeLen || len(key) != 32 {
		t.Fatalf("unexpected greeting %v", m)
	}
	return s, code, key
}

func TestFramesReachTheScreenAndAnswersThePad(t *testing.T) {
	_, base := start(t, nil)
	s, code, _ := openRoom(t, base)
	p := dial(t, base+"/api/pad?code="+strings.ToLower(code))
	if m := read(t, p); m["type"] != "screen" || m["on"] != true {
		t.Fatalf("pad greeting %v", m)
	}
	if m := read(t, s); m["type"] != "pad" || m["on"] != true {
		t.Fatalf("screen notice %v", m)
	}
	write(t, p, `{"t":1}`)
	if m := read(t, s); m["t"] != 1.0 {
		t.Fatalf("frame %v", m)
	}
	write(t, s, `{"type":"buzz","ms":50}`)
	if m := read(t, p); m["type"] != "buzz" {
		t.Fatalf("answer %v", m)
	}
	_ = p.Close(websocket.StatusNormalClosure, "")
	if m := read(t, s); m["type"] != "pad" || m["on"] != false {
		t.Fatalf("goodbye %v", m)
	}
}

func TestRoomsAreSeparate(t *testing.T) {
	_, base := start(t, nil)
	var screens [5]*websocket.Conn
	for i := range screens {
		s, code, _ := openRoom(t, base)
		p := dial(t, base+"/api/pad?code="+code)
		read(t, p)
		read(t, s)
		write(t, p, fmt.Sprintf(`{"t":%d}`, i))
		screens[i] = s
	}
	for i, s := range screens {
		if m := read(t, s); m["t"] != float64(i) {
			t.Fatalf("room %d got %v", i, m)
		}
	}
}

func TestUnknownRoomAndSecondPad(t *testing.T) {
	_, base := start(t, nil)
	closed(t, dial(t, base+"/api/pad?code=0000"), closeNoRoom)
	_, code, _ := openRoom(t, base)
	first := dial(t, base+"/api/pad?code="+code)
	read(t, first)
	closed(t, dial(t, base+"/api/pad?code="+code), closeTaken)
	second := dial(t, base+"/api/pad?code="+code+"&take=1")
	read(t, second)
	closed(t, first, closeReplaced)
}

func TestScreenComesBackOnlyWithItsKey(t *testing.T) {
	_, base := start(t, nil)
	s, code, key := openRoom(t, base)
	p := dial(t, base+"/api/pad?code="+code)
	read(t, p)
	_ = s.Close(websocket.StatusNormalClosure, "")
	if m := read(t, p); m["type"] != "screen" || m["on"] != false {
		t.Fatalf("pad notice %v", m)
	}
	if m := read(t, dial(t, base+"/api/room?code="+code+"&key=wrong")); m["code"] == code {
		t.Fatal("room taken over with a wrong key")
	}
	if m := read(t, dial(t, base+"/api/room?code="+code+"&key="+key)); m["code"] != code || m["pad"] != true {
		t.Fatalf("room not found again: %v", m)
	}
	if m := read(t, p); m["type"] != "screen" || m["on"] != true {
		t.Fatalf("pad notice %v", m)
	}
}

func TestLimits(t *testing.T) {
	r, base := start(t, func(l *Limits) { l.Rooms = 1; l.PerSecond = 5 })
	s, code, _ := openRoom(t, base)
	closed(t, dial(t, base+"/api/room"), websocket.StatusTryAgainLater)
	p := dial(t, base+"/api/pad?code="+code)
	read(t, p)
	for range 6 {
		write(t, p, `{"t":1}`)
	}
	closed(t, p, closeTooMuch)
	r.Sweep(time.Now().Add(time.Hour))
	closed(t, s, closeNoRoom)
	openRoom(t, base) // free again
}

func TestVanishedPhoneIsNoticed(t *testing.T) {
	_, base := start(t, func(l *Limits) { l.Ping = 100 * time.Millisecond })
	s, code, _ := openRoom(t, base)
	p := dial(t, base+"/api/pad?code="+code) // never reads, so it never answers a ping
	_ = p
	if m := read(t, s); m["on"] != true {
		t.Fatalf("notice %v", m)
	}
	if m := read(t, s); m["type"] != "pad" || m["on"] != false {
		t.Fatalf("notice %v", m)
	}
}

func TestForeignPagesAreRefused(t *testing.T) {
	_, base := start(t, nil)
	for origin, ok := range map[string]bool{"https://play.example": true, "https://evil.example": false} {
		c, _, err := websocket.Dial(ctxT(t), base+"/api/room", &websocket.DialOptions{HTTPHeader: http.Header{"Origin": {origin}}})
		if (err == nil) != ok {
			t.Errorf("%s: %v", origin, err)
		}
		if c != nil {
			_ = c.CloseNow()
		}
	}
}

func TestSlowScreenGetsTheNewestFrame(t *testing.T) {
	p := newPeer(nil)
	for i := range 50 {
		p.send(fmt.Appendf(nil, `{"t":%d}`, i))
	}
	if n := len(p.frames); n != 2 {
		t.Fatalf("%d frames waiting", n)
	}
	<-p.frames
	if got := string(<-p.frames); got != `{"t":49}` {
		t.Fatalf("newest frame %s", got)
	}
}
