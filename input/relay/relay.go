// The relay connects phones (pads) with the game on a big screen. Each room has one screen and one pad, or up to
// maxPads for party games; messages are passed on unread. Nothing is stored: rooms live in memory and end with inactivity.
package main

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strconv"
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
	closeFull     = websocket.StatusCode(4403)
	closeTooMuch  = websocket.StatusCode(4429)
)

const (
	codeChars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789" // 32 characters, without 0/O and 1/I
	codeLen   = 4
	maxBytes  = 1024 // one motion frame is about 150 bytes
	maxPads   = 24
	waiting   = 2 // motion frames kept per pad for a slow receiver
)

// Limits protect a small public instance; tests shorten the times.
type Limits struct {
	Rooms      int
	PerSecond  int           // messages per connection, a screen with many pads gets more
	Idle       time.Duration // a room without messages ends
	ScreenGone time.Duration // time for the screen to come back
	Ping       time.Duration

	Conns      int // all connections; below the --concurrency of the hosting, so /health still answers
	PerIP      int // connections from one address: a stand has 20 phones behind one
	Opens      int // new connections per address and minute
	Misses     int // wrong codes per address within MissWindow
	MissWindow time.Duration
	Bytes      int   // per connection and second, a screen with many pads gets more
	DayBytes   int64 // sent by the whole relay in 24 hours, traffic costs money
	Proxy      bool  // behind the front end of the hosting: it names the client
}

var defaultLimits = Limits{Rooms: 200, PerSecond: 150, Idle: 30 * time.Minute, ScreenGone: 2 * time.Minute, Ping: 20 * time.Second,
	Conns: 380, PerIP: 60, Opens: 120, Misses: 20, MissWindow: 10 * time.Minute, Bytes: 64 << 10, DayBytes: 3 << 30}

type peer struct {
	conn    *websocket.Conn
	control chan []byte // never dropped: {"type":...}
	wake    chan struct{}
	mu      sync.Mutex
	frames  map[int][][]byte // per pad only the newest motion counts, old frames are dropped
	spend   func(int) bool   // counts what goes out, false = nothing left today
}

func (r *Relay) newPeer(c *websocket.Conn) *peer {
	return &peer{conn: c, spend: r.guard.spend, control: make(chan []byte, 64), wake: make(chan struct{}, 1), frames: map[int][][]byte{}}
}

func isControl(msg []byte) bool { return bytes.HasPrefix(msg, []byte(`{"type"`)) }

func (p *peer) tell(v map[string]any) { p.send(message(v), 0, true) }

// send queues a message from pad `from` (0 = the screen or the relay itself).
func (p *peer) send(msg []byte, from int, control bool) {
	if p == nil {
		return
	}
	if control {
		select {
		case p.control <- msg:
		default:
			go func() { _ = p.conn.CloseNow() }() // does not read: give up
		}
		return
	}
	p.mu.Lock()
	q := append(p.frames[from], msg)
	p.frames[from] = q[max(0, len(q)-waiting):]
	p.mu.Unlock()
	select {
	case p.wake <- struct{}{}:
	default:
	}
}

// take returns the waiting motion of all pads.
func (p *peer) take() [][]byte {
	p.mu.Lock()
	defer p.mu.Unlock()
	var out [][]byte
	for from, q := range p.frames {
		out = append(out, q...)
		delete(p.frames, from)
	}
	return out
}

func (p *peer) drop(code websocket.StatusCode, reason string) {
	if p != nil {
		go func() { _ = p.conn.Close(code, reason) }()
	}
}

// slot is the place of one phone. The key lets it come back to the same place after a lost connection.
type slot struct {
	peer *peer
	key  string
}

type room struct {
	code, key string
	screen    *peer
	many      bool // opened with ?max=: pads have numbers, messages carry them
	pads      []slot
	last      time.Time // last message or connection
	left      time.Time // when the screen went away
}

// present lists the numbers (from 1) of the connected pads.
func (rm *room) present() []int {
	ids := []int{}
	for i, s := range rm.pads {
		if s.peer != nil {
			ids = append(ids, i+1)
		}
	}
	return ids
}

// place finds the pad's number: its old one with the right key, else one never used, else one that is free again.
func (rm *room) place(id int, key string) int {
	if id > 0 && id <= len(rm.pads) && key != "" && subtle.ConstantTimeCompare([]byte(rm.pads[id-1].key), []byte(key)) == 1 {
		return id
	}
	free := 0
	for i, s := range rm.pads {
		if s.key == "" {
			return i + 1
		}
		if s.peer == nil && free == 0 {
			free = i + 1
		}
	}
	return free
}

func (rm *room) notice(id int, on bool) {
	v := map[string]any{"type": "pad", "on": on}
	if rm.many {
		v["id"] = id
	}
	rm.screen.tell(v)
}

// Relay is an http.Handler with /api/room (screen), /api/pad (phone) and /health.
type Relay struct {
	origins []string
	lim     Limits
	mu      sync.Mutex
	rooms   map[string]*room
	guard   *guard
}

// NewRelay returns a relay that accepts browsers from origins (host patterns) and from its own host.
func NewRelay(origins []string, lim Limits) *Relay {
	return &Relay{origins: origins, lim: lim, rooms: map[string]*room{}, guard: newGuard(lim)}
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

func secret() string {
	b := make([]byte, 16)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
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
func (r *Relay) claim(code, key string, pads int, p *peer) *room {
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
		rm = &room{code: code, key: secret(), many: pads > 0, pads: make([]slot, max(1, min(maxPads, pads)))}
		r.rooms[code] = rm
	}
	rm.screen.drop(closeReplaced, "replaced")
	rm.screen, rm.last = p, now
	hello := map[string]any{"type": "room", "code": rm.code, "key": rm.key, "pad": len(rm.present()) > 0}
	if rm.many {
		hello["pads"] = rm.present()
	}
	p.tell(hello)
	rm.toPads(message(map[string]any{"type": "screen", "on": true}))
	return rm
}

func (rm *room) toPads(msg []byte) {
	for _, s := range rm.pads {
		s.peer.send(msg, 0, true)
	}
}

// fromScreen passes a message on. With many pads it names the receiver first: {"to":3,"type":...}, 0 = everybody.
func (rm *room) fromScreen(msg []byte) {
	if !rm.many {
		rm.pads[0].peer.send(msg, 0, isControl(msg))
		return
	}
	rest, ok := bytes.CutPrefix(msg, []byte(`{"to":`))
	num, rest, found := bytes.Cut(rest, []byte(","))
	id, err := strconv.Atoi(string(num))
	if !ok || !found || err != nil || id < 0 || id > len(rm.pads) {
		return
	}
	out := append([]byte("{"), rest...)
	if id == 0 {
		rm.toPads(out)
		return
	}
	rm.pads[id-1].peer.send(out, 0, true)
}

// fromPad adds the pad's number at the end, where it wins over one the phone may have written itself.
func (rm *room) fromPad(id int, msg []byte) {
	control := isControl(msg)
	if rm.many {
		body, ok := bytes.CutSuffix(msg, []byte("}"))
		if !ok || len(body) < 2 {
			return
		}
		msg = fmt.Appendf(nil, `%s,"from":%d}`, body, id)
	}
	rm.screen.send(msg, id, control)
}

func (r *Relay) serveScreen(w http.ResponseWriter, req *http.Request) {
	c, done, err := r.accept(w, req)
	if err != nil {
		return
	}
	defer done()
	p := r.newPeer(c)
	q := req.URL.Query()
	pads, _ := strconv.Atoi(q.Get("max"))
	rm := r.claim(strings.ToUpper(q.Get("code")), q.Get("key"), pads, p)
	if rm == nil {
		_ = c.Close(websocket.StatusTryAgainLater, "full")
		return
	}
	r.pump(req.Context(), rm, p, r.lim.PerSecond*(1+len(rm.pads)/8), rm.fromScreen)
	r.mu.Lock()
	defer r.mu.Unlock()
	if rm.screen == p {
		rm.screen, rm.left = nil, time.Now()
		rm.toPads(message(map[string]any{"type": "screen", "on": false}))
	}
}

func (r *Relay) servePad(w http.ResponseWriter, req *http.Request) {
	c, done, err := r.accept(w, req)
	if err != nil {
		return
	}
	defer done()
	p := r.newPeer(c)
	q := req.URL.Query()
	r.mu.Lock()
	rm := r.rooms[strings.ToUpper(q.Get("code"))]
	if rm == nil {
		r.mu.Unlock()
		r.guard.miss(r.client(req))
		_ = c.Close(closeNoRoom, "no room")
		return
	}
	id, greeting := 1, map[string]any{"type": "screen", "on": rm.screen != nil}
	if rm.many {
		num, _ := strconv.Atoi(q.Get("id"))
		if id = rm.place(num, q.Get("pad")); id == 0 {
			r.mu.Unlock()
			_ = c.Close(closeFull, "full")
			return
		}
		if rm.pads[id-1].key == "" || q.Get("pad") != rm.pads[id-1].key {
			rm.pads[id-1].key = secret()
		}
		greeting["id"], greeting["key"] = id, rm.pads[id-1].key
	} else if rm.pads[0].peer != nil && q.Get("take") != "1" {
		r.mu.Unlock()
		_ = c.Close(closeTaken, "taken")
		return
	}
	place := &rm.pads[id-1]
	place.peer.drop(closeReplaced, "replaced")
	place.peer, rm.last = p, time.Now()
	p.tell(greeting)
	rm.notice(id, true)
	r.mu.Unlock()

	r.pump(req.Context(), rm, p, r.lim.PerSecond, func(msg []byte) { rm.fromPad(id, msg) })
	r.mu.Lock()
	defer r.mu.Unlock()
	if place.peer == p {
		place.peer = nil
		rm.notice(id, false)
	}
}

var errBusy = errors.New("too many connections")

// accept opens the connection if the guard agrees; done has to be called at its end.
func (r *Relay) accept(w http.ResponseWriter, req *http.Request) (c *websocket.Conn, done func(), err error) {
	ip := r.client(req)
	if !r.guard.enter(ip) {
		http.Error(w, "too many connections, try again later", http.StatusTooManyRequests)
		return nil, nil, errBusy
	}
	done = func() { r.guard.leave(ip) }
	c, err = websocket.Accept(w, req, &websocket.AcceptOptions{OriginPatterns: r.origins})
	if err != nil {
		done()
		return nil, nil, err
	}
	c.SetReadLimit(maxBytes)
	return c, done, nil
}

// pump hands the messages of p to pass until p is gone.
func (r *Relay) pump(ctx context.Context, rm *room, p *peer, perSecond int, pass func([]byte)) {
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	defer func() { _ = p.conn.CloseNow() }()
	go func() {
		defer cancel()
		if err := p.write(ctx, r.lim.Ping); err != nil && !errors.Is(err, context.Canceled) {
			_ = p.conn.CloseNow()
		}
	}()
	window, count, size := time.Now(), 0, 0
	perSecondBytes := r.lim.Bytes * max(1, perSecond/r.lim.PerSecond)
	for {
		typ, msg, err := p.conn.Read(ctx)
		if err != nil {
			return
		}
		now := time.Now()
		if now.Sub(window) >= time.Second {
			window, count, size = now, 0, 0
		}
		count++
		size += len(msg)
		if count > perSecond || size > perSecondBytes {
			_ = p.conn.Close(closeTooMuch, "too many messages")
			return
		}
		if typ != websocket.MessageText {
			continue
		}
		r.mu.Lock()
		rm.last = now
		pass(msg)
		r.mu.Unlock()
	}
}

func (p *peer) write(ctx context.Context, ping time.Duration) error {
	tick := time.NewTicker(ping)
	defer tick.Stop()
	put := func(msg []byte) error {
		if !p.spend(len(msg)) {
			_ = p.conn.Close(websocket.StatusTryAgainLater, "enough for today")
			return errBusy
		}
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
			case <-p.wake:
				for _, m := range p.take() {
					if err = put(m); err != nil {
						break
					}
				}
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
	r.guard.sweep(now)
	r.mu.Lock()
	defer r.mu.Unlock()
	for code, rm := range r.rooms {
		if now.Sub(rm.last) > r.lim.Idle || (rm.screen == nil && now.Sub(rm.left) > r.lim.ScreenGone) {
			rm.screen.drop(closeNoRoom, "expired")
			for _, s := range rm.pads {
				s.peer.drop(closeNoRoom, "expired")
			}
			delete(r.rooms, code)
		}
	}
}
