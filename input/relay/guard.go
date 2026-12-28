package main

import (
	"net"
	"net/http"
	"net/netip"
	"strings"
	"sync"
	"time"
)

// guard keeps strangers from filling the relay or running up its bill: connections and tries per address,
// connections altogether, and the traffic of a day (the only cost without a natural end).
type guard struct {
	lim      Limits
	mu       sync.Mutex
	visitors map[string]*visitor
	conns    int
	day      time.Time
	sent     int64
}

type visitor struct {
	conns  int
	opens  bucket // new connections
	misses bucket // wrong room codes
}

// bucket holds up to size tokens and gets them back evenly within per.
type bucket struct {
	used float64
	at   time.Time
}

func (b *bucket) level(now time.Time, size int, per time.Duration) float64 {
	b.used = max(0, b.used-float64(size)*float64(now.Sub(b.at))/float64(per))
	b.at = now
	return b.used
}

func newGuard(lim Limits) *guard {
	return &guard{lim: lim, visitors: map[string]*visitor{}, day: time.Now()}
}

// enter admits a connection from ip; every admitted one has to leave again.
func (g *guard) enter(ip string) bool {
	g.mu.Lock()
	defer g.mu.Unlock()
	now := time.Now()
	v := g.visitors[ip]
	if v == nil {
		v = &visitor{}
		g.visitors[ip] = v
	}
	if g.over(now) || g.conns >= g.lim.Conns || v.conns >= g.lim.PerIP ||
		v.misses.level(now, g.lim.Misses, g.lim.MissWindow) > float64(g.lim.Misses-1) ||
		v.opens.level(now, g.lim.Opens, time.Minute) > float64(g.lim.Opens-1) {
		return false
	}
	v.opens.used++
	v.conns++
	g.conns++
	return true
}

func (g *guard) leave(ip string) {
	g.mu.Lock()
	defer g.mu.Unlock()
	g.conns--
	if v := g.visitors[ip]; v != nil {
		v.conns--
	}
}

// miss counts a wrong code: with four characters somebody could try them all.
func (g *guard) miss(ip string) {
	g.mu.Lock()
	defer g.mu.Unlock()
	if v := g.visitors[ip]; v != nil {
		v.misses.level(time.Now(), g.lim.Misses, g.lim.MissWindow)
		v.misses.used++
	}
}

func (g *guard) over(now time.Time) bool {
	if now.Sub(g.day) > 24*time.Hour {
		g.day, g.sent = now, 0
	}
	return g.sent >= g.lim.DayBytes
}

// spend counts traffic going out and reports whether there is some left today.
func (g *guard) spend(n int) bool {
	g.mu.Lock()
	defer g.mu.Unlock()
	g.sent += int64(n)
	return !g.over(time.Now())
}

// sweep forgets addresses that are gone and have nothing on their account.
func (g *guard) sweep(now time.Time) {
	g.mu.Lock()
	defer g.mu.Unlock()
	for ip, v := range g.visitors {
		if v.conns == 0 && v.opens.level(now, g.lim.Opens, time.Minute) == 0 && v.misses.level(now, g.lim.Misses, g.lim.MissWindow) == 0 {
			delete(g.visitors, ip)
		}
	}
}

// client is the address a request comes from. Behind Cloud Run the front end appends the real one as the last entry
// of X-Forwarded-For; everything before it is written by the client and worth nothing.
func (r *Relay) client(req *http.Request) string {
	host, _, err := net.SplitHostPort(req.RemoteAddr)
	if err != nil {
		host = req.RemoteAddr
	}
	if r.lim.Proxy {
		if h := req.Header.Values("X-Forwarded-For"); len(h) > 0 {
			all := strings.Split(h[len(h)-1], ",")
			host = strings.TrimSpace(all[len(all)-1])
		}
	}
	a, err := netip.ParseAddr(host)
	if err != nil {
		return "?"
	}
	a = a.Unmap()
	if a.Is6() { // one household or phone has a whole /64
		p, _ := a.WithZone("").Prefix(64)
		return p.String()
	}
	return a.String()
}
