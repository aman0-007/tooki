// Command loadtest measures how many requests a Tooki gateway handles and how
// much time it adds. "make loadtest" runs it against a throwaway copy.
package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"slices"
	"strings"
	"sync"
	"time"
)

const (
	control = "http://gateway:8081"
	data    = "http://gateway:8080"
	backend = "http://172.29.0.10:9000"
	keys    = 16 // limits are per key; several keys keep them out of the way
)

func main() {
	if len(os.Args) > 1 && os.Args[1] == "backend" {
		body := []byte(`{"items":["` + strings.Repeat("x", 1000) + `"]}`)
		_ = http.ListenAndServe(":9000", http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write(body)
		}))
		return
	}
	d, err := time.ParseDuration(os.Getenv("DURATION"))
	if err != nil {
		d = 10 * time.Second
	}
	a := &admin{}
	a.call("POST", "/api/auth/signup", map[string]any{"email": "load@example.com", "password": "a load of parrots", "workspace_slug": "load"})
	plain, cached, limited := a.door("/plain", 0, 1000000, keys), a.door("/cached", 60, 1000000, keys), a.door("/limited", 0, 60, 1)

	fmt.Printf("%-34s %8s %10s %8s %8s %8s\n", "", "callers", "req/s", "p50 ms", "p95 ms", "p99 ms")
	bad := false
	for _, t := range []struct {
		name, url string
		keys      []string
		callers   int
		want      []int
	}{
		{"Straight to the backend", backend + "/", nil, 64, []int{200}},
		{"Through Tooki", data + "/load/plain/", plain, 1, []int{200}},
		{"Through Tooki", data + "/load/plain/", plain, 16, []int{200}},
		{"Through Tooki", data + "/load/plain/", plain, 64, []int{200}},
		{"Through Tooki", data + "/load/plain/", plain, 150, []int{200}},
		{"Answered from the cache", data + "/load/cached/", cached, 64, []int{200}},
		{"Turned away, over the limit", data + "/load/limited/", limited, 64, []int{200, 429}},
	} {
		r := run(t.url, t.keys, t.callers, d)
		fmt.Printf("%-34s %8d %10.0f %8.2f %8.2f %8.2f\n", t.name, t.callers, float64(len(r.took))/d.Seconds(), r.pct(50), r.pct(95), r.pct(99))
		for s, n := range r.status {
			if !slices.Contains(t.want, s) {
				bad = true
				fmt.Printf("   UNEXPECTED: %d answers with status %d (0 = no answer)\n", n, s)
			}
		}
	}
	if bad {
		os.Exit(1)
	}
}

type result struct {
	took   []time.Duration // sorted
	status map[int]int
}

func (r result) pct(p int) float64 {
	if len(r.took) == 0 {
		return 0
	}
	return float64(r.took[min(len(r.took)-1, len(r.took)*p/100)].Microseconds()) / 1000
}

// run keeps a number of callers busy, each sending its next request when the
// last one is answered.
func run(url string, keys []string, callers int, d time.Duration) result {
	hc := &http.Client{Timeout: 10 * time.Second, Transport: &http.Transport{MaxIdleConnsPerHost: callers, MaxConnsPerHost: callers}}
	defer hc.CloseIdleConnections()
	parts := make([]result, callers)
	var wg sync.WaitGroup
	end := time.Now().Add(d)
	for i := range callers {
		wg.Add(1)
		go func() {
			defer wg.Done()
			r := result{status: map[int]int{}}
			for time.Now().Before(end) {
				req, _ := http.NewRequest("GET", url, nil)
				if len(keys) > 0 {
					req.Header.Set("X-API-Key", keys[i%len(keys)])
				}
				start, status := time.Now(), 0
				if resp, err := hc.Do(req); err == nil {
					if _, err = io.Copy(io.Discard, resp.Body); err == nil {
						status = resp.StatusCode
					}
					resp.Body.Close()
				}
				r.took = append(r.took, time.Since(start))
				r.status[status]++
			}
			parts[i] = r
		}()
	}
	wg.Wait()
	all := result{status: map[int]int{}}
	for _, p := range parts {
		all.took = append(all.took, p.took...)
		for s, n := range p.status {
			all.status[s] += n
		}
	}
	slices.Sort(all.took)
	return all
}

type admin struct{ cookie string }

func (a *admin) call(method, path string, body any) map[string]any {
	b, _ := json.Marshal(body)
	req, _ := http.NewRequest(method, control+path, bytes.NewReader(b))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Origin", control)
	req.Header.Set("Cookie", a.cookie)
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		fail(err)
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(resp.Body)
	if resp.StatusCode > 299 {
		fail(fmt.Errorf("%s %s: %d %s", method, path, resp.StatusCode, raw))
	}
	for _, c := range resp.Cookies() {
		a.cookie = c.Name + "=" + c.Value
	}
	var m map[string]any
	_ = json.Unmarshal(raw, &m)
	return m
}

func (a *admin) door(path string, ttl, rpm, n int) (out []string) {
	m := a.call("POST", "/api/routes", map[string]any{"path_prefix": path, "target_url": backend, "cache_ttl_sec": ttl, "rate_limit_rpm": rpm, "max_concurrent": 1000})
	for i := range n {
		k := a.call("POST", "/api/routes/"+m["id"].(string)+"/keys", map[string]any{"name": fmt.Sprint(i)})
		out = append(out, k["key"].(string))
	}
	return out
}

func fail(err error) {
	fmt.Fprintln(os.Stderr, "loadtest:", err)
	os.Exit(1)
}
