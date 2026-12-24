// The relay connects a phone (pad) with the game on a big screen. Each room has one screen and one pad; messages are
// passed on unread. Nothing is stored: rooms live in memory and end with inactivity.
package main

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/coder/websocket"
)

// Close codes the clients act on.
const (
	closeNoRoom   = websocket.StatusCode(4404)
	closeTaken    = websocket.StatusCode(4409)
	closeReplaced = websocket.StatusCode(4410)
	closeTooMuch  = websocket.StatusCode(4429)
)

const (
	codeChars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789" // 32 characters, without 0/O and 1/I
	codeLen   = 4
	maxBytes  = 1024 // one motion frame is about 150 bytes
)

// Limits protect a small public instance; tests shorten the times.
type Limits struct {
	Rooms      int
	PerSecond  int           // messages per connection
	Idle       time.Duration // a room without messages ends
	ScreenGone time.Duration // time for the screen to come back
	Ping       time.Duration
}

var defaultLimits = Limits{Rooms: 200, PerSecond: 150, Idle: 30 * time.Minute, ScreenGone: 2 * time.Minute, Ping: 20 * time.Second}

type peer struct {
	conn    *websocket.Conn
	control chan []byte // never dropped: {"type":...}
	frames  chan []byte // only the newest motion counts, old frames are dropped
}

func newPeer(c *websocket.Conn) *peer {
	return &peer{conn: c, control: make(chan []byte, 16), frames: make(chan []byte, 2)}
}

func (p *peer) send(msg []byte) {
	if p == nil {
		return
	}
	if bytes.HasPrefix(msg, []byte(`{"type"`)) {
		select {
		case p.control <- msg:
		default:
			go func() { _ = p.conn.CloseNow() }() // does not read: give up
		}
		return
	}
	for {
		select {
		case p.frames <- msg:
			return
		default:
		}
		select {
		case <-p.frames:
		default:
		}
	}
}

func (p *peer) drop(code websocket.StatusCode, reason string) {
	if p != nil {
		go func() { _ = p.conn.Close(code, reason) }()
	}
}

type room struct {
	code, key   string
	screen, pad *peer
	last        time.Time // last message or connection
	left        time.Time // when the screen went away
}

// Relay is an http.Handler with /api/room (screen), /api/pad (phone) and /health.
type Relay struct {
	origins []string
	lim     Limits
	mu      sync.Mutex
	rooms   map[string]*room
}

// NewRelay returns a relay that accepts browsers from origins (host patterns) and from its own host.
func NewRelay(origins []string, lim Limits) *Relay {
	return &Relay{origins: origins, lim: lim, rooms: map[string]*room{}}
}

func (r *Relay) register(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/room", r.serveScreen)
	mux.HandleFunc("GET /api/pad", r.servePad)
	mux.HandleFunc("GET /health", func(w http.ResponseWriter, _ *http.Request) { _, _ = w.Write([]byte("ok\n")) })
}

func randomCode() string {
	b := make([]byte, codeLen)
	_, _ = rand.Read(b)
	for i := range b {
		b[i] = codeChars[int(b[i])%len(codeChars)]
	}
	return string(b)
}

func message(v map[string]any) []byte {
	// "type" has to come first: peers and the relay recognise control messages by it
	t, _ := json.Marshal(v["type"])
	delete(v, "type")
	rest, _ := json.Marshal(v)
	out := append([]byte(`{"type":`), t...)
	if len(rest) > 2 {
		out = append(append(out, ','), rest[1:]...)
		return out
	}
	return append(out, '}')
}

// claim finds the screen's old room (code and key) or opens a new one.
func (r *Relay) claim(code, key string, p *peer) *room {
	r.mu.Lock()
	defer r.mu.Unlock()
	now := time.Now()
	rm := r.rooms[code]
	if rm == nil || subtle.ConstantTimeCompare([]byte(rm.key), []byte(key)) != 1 {
		if len(r.rooms) >= r.lim.Rooms {
			return nil
		}
		for code = randomCode(); r.rooms[code] != nil; code = randomCode() {
		}
		b := make([]byte, 16)
		_, _ = rand.Read(b)
		rm = &room{code: code, key: hex.EncodeToString(b)}
		r.rooms[code] = rm
	}
	rm.screen.drop(closeReplaced, "replaced")
	rm.screen, rm.last = p, now
	p.send(message(map[string]any{"type": "room", "code": rm.code, "key": rm.key, "pad": rm.pad != nil}))
	rm.pad.send(message(map[string]any{"type": "screen", "on": true}))
	return rm
}

func (r *Relay) serveScreen(w http.ResponseWriter, req *http.Request) {
	c, err := r.accept(w, req)
	if err != nil {
		return
	}
	p := newPeer(c)
	q := req.URL.Query()
	rm := r.claim(strings.ToUpper(q.Get("code")), q.Get("key"), p)
	if rm == nil {
		_ = c.Close(websocket.StatusTryAgainLater, "full")
		return
	}
	r.pump(req.Context(), rm, p, func() *peer { return rm.pad })
	r.mu.Lock()
	defer r.mu.Unlock()
	if rm.screen == p {
		rm.screen, rm.left = nil, time.Now()
		rm.pad.send(message(map[string]any{"type": "screen", "on": false}))
	}
}

func (r *Relay) servePad(w http.ResponseWriter, req *http.Request) {
	c, err := r.accept(w, req)
	if err != nil {
		return
	}
	p := newPeer(c)
	q := req.URL.Query()
	r.mu.Lock()
	rm := r.rooms[strings.ToUpper(q.Get("code"))]
	if rm == nil {
		r.mu.Unlock()
		_ = c.Close(closeNoRoom, "no room")
		return
	}
	if rm.pad != nil && q.Get("take") != "1" {
		r.mu.Unlock()
		_ = c.Close(closeTaken, "taken")
		return
	}
	rm.pad.drop(closeReplaced, "replaced")
	rm.pad, rm.last = p, time.Now()
	p.send(message(map[string]any{"type": "screen", "on": rm.screen != nil}))
	rm.screen.send(message(map[string]any{"type": "pad", "on": true}))
	r.mu.Unlock()

	r.pump(req.Context(), rm, p, func() *peer { return rm.screen })
	r.mu.Lock()
	defer r.mu.Unlock()
	if rm.pad == p {
		rm.pad = nil
		rm.screen.send(message(map[string]any{"type": "pad", "on": false}))
	}
}

func (r *Relay) accept(w http.ResponseWriter, req *http.Request) (*websocket.Conn, error) {
	c, err := websocket.Accept(w, req, &websocket.AcceptOptions{OriginPatterns: r.origins})
	if err != nil {
		return nil, err
	}
	c.SetReadLimit(maxBytes)
	return c, nil
}

// pump passes messages from p to other() until p is gone.
func (r *Relay) pump(ctx context.Context, rm *room, p *peer, other func() *peer) {
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	defer func() { _ = p.conn.CloseNow() }()
	go func() {
		defer cancel()
		if err := p.write(ctx, r.lim.Ping); err != nil && !errors.Is(err, context.Canceled) {
			_ = p.conn.CloseNow()
		}
	}()
	window, count := time.Now(), 0
	for {
		typ, msg, err := p.conn.Read(ctx)
		if err != nil {
			return
		}
		now := time.Now()
		if now.Sub(window) >= time.Second {
			window, count = now, 0
		}
		if count++; count > r.lim.PerSecond {
			_ = p.conn.Close(closeTooMuch, "too many messages")
			return
		}
		if typ != websocket.MessageText {
			continue
		}
		r.mu.Lock()
		rm.last = now
		other().send(msg)
		r.mu.Unlock()
	}
}

func (p *peer) write(ctx context.Context, ping time.Duration) error {
	tick := time.NewTicker(ping)
	defer tick.Stop()
	put := func(msg []byte) error {
		wctx, cancel := context.WithTimeout(ctx, 5*time.Second)
		defer cancel()
		return p.conn.Write(wctx, websocket.MessageText, msg)
	}
	for {
		var err error
		select { // control first
		case m := <-p.control:
			err = put(m)
		default:
			select {
			case <-ctx.Done():
				return ctx.Err()
			case m := <-p.control:
				err = put(m)
			case m := <-p.frames:
				err = put(m)
			case <-tick.C: // finds phones that vanished without a goodbye
				pctx, cancel := context.WithTimeout(ctx, ping/2)
				err = p.conn.Ping(pctx)
				cancel()
			}
		}
		if err != nil {
			return err
		}
	}
}

// Sweep ends rooms nobody uses any more.
func (r *Relay) Sweep(now time.Time) {
	r.mu.Lock()
	defer r.mu.Unlock()
	for code, rm := range r.rooms {
		if now.Sub(rm.last) > r.lim.Idle || (rm.screen == nil && now.Sub(rm.left) > r.lim.ScreenGone) {
			rm.screen.drop(closeNoRoom, "expired")
			rm.pad.drop(closeNoRoom, "expired")
			delete(r.rooms, code)
		}
	}
}
