// Command gateway runs the Tooki control plane and data plane.
package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/signal"
	"sync"
	"syscall"
	"time"

	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"tooki/internal/alert"
	"tooki/internal/api"
	"tooki/internal/cache"
	"tooki/internal/config"
	"tooki/internal/database/db"
	"tooki/internal/httpx"
	"tooki/internal/keycache"
	"tooki/internal/logger"
	"tooki/internal/logstream"
	"tooki/internal/middleware"
	"tooki/internal/proxy"
	"tooki/internal/ratelimit"
	"tooki/internal/redisx"
	"tooki/internal/resilience"
	"tooki/internal/routecache"
	"tooki/internal/secrets"
	"tooki/internal/shield"
)

func main() {
	log := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	if len(os.Args) > 1 {
		switch os.Args[1] {
		case "healthcheck": // used by the container healthcheck (no shell in the image)
			os.Exit(healthcheck())
		case "check": // are the settings fine to start with?
			if _, err := config.Load(); err != nil {
				fmt.Fprintln(os.Stderr, "Not starting:", err)
				os.Exit(1)
			}
			return
		case "watch":
			os.Exit(watch(log))
		case "alert-test":
			os.Exit(alertTest(log))
		default:
			fmt.Fprintln(os.Stderr, "unknown command:", os.Args[1])
			os.Exit(2)
		}
	}

	cfg, err := config.Load()
	if err != nil {
		log.Error("config error", "err", err.Error())
		os.Exit(1)
	}

	for _, w := range cfg.Warnings {
		log.Warn("config warning", "detail", w)
	}

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	// pgxpool connects lazily; /healthz pings it.
	pcfg, err := pgxpool.ParseConfig(cfg.DatabaseURL)
	if err != nil {
		log.Error("invalid DATABASE_URL") // never log the URL: it contains credentials
		os.Exit(1)
	}
	pcfg.MaxConns = cfg.DBMaxConns // bounded: this is what the auth fallback hits when Redis is down
	pool, err := pgxpool.NewWithConfig(ctx, pcfg)
	if err != nil {
		log.Error("cannot create database pool")
		os.Exit(1)
	}
	defer pool.Close()

	rdb, err := redisx.Open(cfg.RedisURL, cfg.DepTimeout)
	if err != nil {
		log.Error("invalid REDIS_URL")
		os.Exit(1)
	}
	defer rdb.Close()

	box, err := secrets.New(cfg.EncryptionKey)
	if err != nil {
		log.Error("invalid ENCRYPTION_KEY")
		os.Exit(1)
	}
	spec, err := os.ReadFile(cfg.OpenAPIPath)
	if err != nil {
		log.Error("cannot read OpenAPI file", "path", cfg.OpenAPIPath)
		os.Exit(1)
	}

	q := db.New(pool)
	routes := routecache.New(rdb, q, cfg.RedisTimeout)
	keys := keycache.New(rdb, q, cfg.RedisTimeout)
	hub := logstream.New()
	rec := logger.New(logger.PGStore{Q: q}, log, logger.Options{Buffer: cfg.LogBuffer, BatchSize: cfg.LogBatchSize, Retention: cfg.LogRetention, Hub: hub})
	rec.Start()
	var allow []string
	for _, p := range cfg.UpstreamAllowCIDR {
		allow = append(allow, p.String())
	}

	alerts, err := alert.New(cfg.AlertWebhook, cfg.AlertName, log)
	if err != nil {
		log.Error("config error", "err", err.Error())
		os.Exit(1)
	}
	go alerts.Run(ctx)

	guards := resilience.New(resilience.Config{
		MinRequests: cfg.BreakerMinRequests, FailureRatio: cfg.BreakerFailureRatio, OpenFor: cfg.BreakerOpenFor,
		HalfOpenMax: cfg.BreakerHalfOpenMax, Window: cfg.BreakerWindow, OnChange: doorAlerts(alerts, q),
	})
	sh := shield.New(shield.Config{
		MaxConnsPerIP: cfg.ShieldMaxConns, BurstLimit: cfg.ShieldBurstLimit, BurstWindow: cfg.ShieldBurstWin,
		BanDuration: cfg.ShieldBanFor, AuthFailLimit: cfg.ShieldAuthFails, AuthFailWindow: cfg.ShieldAuthWindow,
		TrustedProxies: cfg.TrustedProxies, Allowlist: cfg.ShieldAllowlist,
	}, log)
	sh.Start(ctx)

	control := api.New(api.Deps{
		Breakers: guards,
		Pool:     pool, Redis: rdb, Box: box, Routes: routes, Keys: keys, Log: log, DepTimeout: cfg.DepTimeout,
		SessionTTL: cfg.SessionTTL, CookieSecure: cfg.CookieSecure, Signups: cfg.Signups, AllowedOrigins: cfg.AllowedOrigins,
		OpenAPI: spec, AllowCIDRs: allow, TrustedProxies: cfg.TrustedProxies, Hub: hub,
	})
	// Order: request ID, then logging (outside everything below, so every outcome is recorded),
	// then recover, then the shield, then the proxy (route, auth, limiter, cache, bulkhead, breaker).
	data := middleware.RequestID(rec.Middleware(middleware.Recover(log)(sh.Middleware(proxy.New(proxy.Options{
		Routes: routes, Keys: keys, Limiter: ratelimit.New(rdb, cfg.RedisTimeout),
		Box: box, AllowCIDRs: cfg.UpstreamAllowCIDR, TrustedProxies: cfg.TrustedProxies, WriteTimeout: cfg.WriteTimeout, MaxBodyBytes: cfg.MaxBodyBytes, Log: log,
		Cache: cache.New(rdb, cfg.RedisTimeout, cfg.CacheMaxBodyBytes), Guards: guards, Shield: sh,
	})))))

	to := httpx.Timeouts{ReadHeader: cfg.ReadHeaderTimeout, Read: cfg.ReadTimeout, Write: cfg.WriteTimeout, Idle: cfg.IdleTimeout}
	newSrv := func(port string, h http.Handler) *http.Server { return httpx.NewServer(":"+port, h, to) }
	srvs := []*http.Server{newSrv(cfg.ControlPlanePort, control), newSrv(cfg.DataPlanePort, data)}
	srvs[0].RegisterOnShutdown(hub.Close) // end live-log streams so they don't hold shutdown open
	errc := make(chan error, len(srvs))
	for _, sv := range srvs {
		ln, err := net.Listen("tcp", sv.Addr)
		if err != nil {
			log.Error("cannot listen", "addr", sv.Addr)
			os.Exit(1)
		}
		if sv.Addr == ":"+cfg.DataPlanePort {
			ln = sh.Listener(ln) // per-IP connection cap on the data plane only
		}
		go func() {
			log.Info("listening", "addr", sv.Addr)
			errc <- sv.Serve(ln)
		}()
	}
	shutdownDone := make(chan struct{})
	go func() {
		<-ctx.Done()
		defer close(shutdownDone)
		sctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		var wg sync.WaitGroup // in parallel: a slow control plane must not eat the data plane's budget
		for _, sv := range srvs {
			wg.Add(1)
			go func() {
				defer wg.Done()
				_ = sv.Shutdown(sctx)
			}()
		}
		wg.Wait()
	}()
	err = <-errc
	if errors.Is(err, http.ErrServerClosed) {
		<-shutdownDone // wait until in-flight requests finished, then flush logs and counters
	}
	rec.Close()
	if err != nil && !errors.Is(err, http.ErrServerClosed) {
		log.Error("server error", "err", err.Error())
		os.Exit(1)
	}
}

func healthcheck() int {
	port := os.Getenv("CONTROL_PLANE_PORT")
	if port == "" {
		port = "8081"
	}
	c := http.Client{Timeout: 3 * time.Second}
	resp, err := c.Get("http://127.0.0.1:" + port + "/healthz")
	if err != nil {
		return 1
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return 1
	}
	return 0
}

// doorAlerts reports routes whose backend keeps failing.
func doorAlerts(n *alert.Notifier, q *db.Queries) func(string, resilience.Change) {
	return func(routeID string, c resilience.Change) {
		key := "door:" + routeID
		if c == resilience.Gone {
			n.Forget(key)
			return
		}
		n.Set(key, c == resilience.Tripped, func(ctx context.Context) string {
			name := "A door"
			var id pgtype.UUID
			ctx, cancel := context.WithTimeout(ctx, time.Second)
			defer cancel()
			if id.Scan(routeID) == nil {
				if a, err := q.GetRouteAddress(ctx, id); err == nil {
					name = "/" + a.WorkspaceSlug + a.PathPrefix
				}
			}
			if c == resilience.Tripped {
				return name + " tripped: its backend keeps failing. Callers get 503 while Tooki keeps testing it."
			}
			return name + " works again."
		})
	}
}

// watch runs beside the gateway as its own process.
func watch(log *slog.Logger) int {
	n, err := alert.New(os.Getenv("ALERT_WEBHOOK_URL"), os.Getenv("DOMAIN"), log)
	if err != nil {
		log.Error("config error", "err", err.Error())
		return 1
	}
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()
	if n == nil {
		log.Warn("ALERT_WEBHOOK_URL is not set: nobody will be told about problems")
		<-ctx.Done()
		return 0
	}
	log.Info("watching")
	(&alert.Watch{
		N: n, HealthURL: os.Getenv("WATCH_URL"), Every: 10 * time.Second, Fails: 3,
		BackupDir: os.Getenv("WATCH_BACKUP_DIR"), BackupAge: 26 * time.Hour, Grace: time.Hour,
	}).Run(ctx)
	return 0
}

func alertTest(log *slog.Logger) int {
	n, err := alert.New(os.Getenv("ALERT_WEBHOOK_URL"), os.Getenv("DOMAIN"), log)
	if err == nil && n == nil {
		err = errors.New("ALERT_WEBHOOK_URL is not set")
	}
	if err == nil {
		err = n.Send(context.Background(), "This is a test. Alerts work.")
	}
	if err != nil {
		fmt.Fprintln(os.Stderr, "Not sent:", err)
		return 1
	}
	fmt.Println("Sent. Check your channel.")
	return 0
}
