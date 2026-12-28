package main

import (
	"context"
	"errors"
	"flag"
	"log"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"
)

func env(name, fallback string) string {
	if v := os.Getenv(name); v != "" {
		return v
	}
	return fallback
}

func main() {
	addr := flag.String("addr", ":"+env("PORT", "8070"), "listen address")
	origins := flag.String("origins", env("ORIGINS", "stefaneicher.github.io,127.0.0.1:*,localhost:*"), "hosts whose pages may connect (comma separated), besides the own host")
	static := flag.String("static", "", "development: also serve this site (scripts/site.sh), its games then use this relay")
	flag.Parse()

	lim := defaultLimits
	lim.Proxy = os.Getenv("K_SERVICE") != "" // set by Cloud Run
	relay := NewRelay(strings.Split(*origins, ","), lim)
	mux := http.NewServeMux()
	relay.register(mux)
	if *static != "" {
		mux.HandleFunc("GET /tennis/static/relay.json", func(w http.ResponseWriter, _ *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"url":"self"}`))
		})
		mux.Handle("GET /", http.FileServer(http.Dir(*static)))
	}
	srv := &http.Server{Addr: *addr, Handler: mux, ReadHeaderTimeout: 10 * time.Second, IdleTimeout: time.Minute, MaxHeaderBytes: 16 << 10}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	go func() {
		for t := time.NewTicker(30 * time.Second); ; {
			select {
			case <-ctx.Done():
				_ = srv.Close()
				return
			case now := <-t.C:
				relay.Sweep(now)
			}
		}
	}()
	log.Printf("relay on %s, origins %s", *addr, *origins)
	if err := srv.ListenAndServe(); !errors.Is(err, http.ErrServerClosed) {
		log.Fatal(err)
	}
}
