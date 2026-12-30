// Package alert tells the operator over a webhook when something breaks and
// when it works again.
package alert

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/url"
	"sort"
	"strings"
	"sync"
	"time"
)

const (
	minGap   = time.Minute      // at most one message per thing in this time
	retry    = 30 * time.Second // after a failed delivery
	tick     = 2 * time.Second  // problems within one tick share a message
	maxLines = 10
)

// Text writes the message. It runs just before sending, so it may look things up.
type Text func(ctx context.Context) string

type item struct {
	down, sent bool // now, and as last told to the operator
	text       Text
	last       time.Time
}

// Notifier compares what is broken with what it last said, and sends the
// difference. Something that breaks and recovers in between is not reported, and
// a failed delivery is simply tried again. A nil Notifier does nothing.
type Notifier struct {
	url  *url.URL
	name string
	log  *slog.Logger
	hc   *http.Client

	mu      sync.Mutex
	items   map[string]*item
	notTill time.Time
}

// New returns nil when raw is empty: alerts are off.
func New(raw, name string, log *slog.Logger) (*Notifier, error) {
	if raw == "" {
		return nil, nil
	}
	u, err := url.Parse(raw)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" {
		return nil, errors.New("ALERT_WEBHOOK_URL must be an http or https address") // it holds a secret: don't print it
	}
	if name == "" {
		name = "Tooki"
	}
	return &Notifier{
		url: u, name: name, log: log, items: map[string]*item{},
		hc: &http.Client{Timeout: 10 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }},
	}, nil
}

// Set records the state of one thing. It never blocks on the network.
func (n *Notifier) Set(key string, down bool, text Text) {
	if n == nil {
		return
	}
	n.mu.Lock()
	defer n.mu.Unlock()
	it := n.items[key]
	if it == nil {
		if !down {
			return
		}
		it = &item{}
		n.items[key] = it
	}
	it.down, it.text = down, text
}

// Forget drops something that no longer exists.
func (n *Notifier) Forget(key string) {
	if n == nil {
		return
	}
	n.mu.Lock()
	delete(n.items, key)
	n.mu.Unlock()
}

// Run sends messages until ctx ends.
func (n *Notifier) Run(ctx context.Context) {
	if n == nil {
		return
	}
	t := time.NewTicker(tick)
	defer t.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case now := <-t.C:
			n.flush(ctx, now)
		}
	}
}

func (n *Notifier) flush(ctx context.Context, now time.Time) {
	type change struct {
		key  string
		it   *item
		down bool
		text Text
	}
	var due []change
	n.mu.Lock()
	if now.Before(n.notTill) {
		n.mu.Unlock()
		return
	}
	for k, it := range n.items {
		if now.Sub(it.last) < minGap {
			continue
		}
		if it.down != it.sent {
			due = append(due, change{k, it, it.down, it.text})
		} else if !it.down {
			delete(n.items, k)
		}
	}
	n.mu.Unlock()
	if len(due) == 0 {
		return
	}
	sort.Slice(due, func(i, j int) bool { // problems first
		if due[i].down != due[j].down {
			return due[i].down
		}
		return due[i].key < due[j].key
	})
	var lines []string
	for i, c := range due {
		if i == maxLines {
			lines = append(lines, fmt.Sprintf("…and %d more", len(due)-i))
			break
		}
		mark := "✅ "
		if c.down {
			mark = "🔴 "
		}
		lines = append(lines, mark+c.text(ctx))
	}
	err := n.Send(ctx, strings.Join(lines, "\n"))
	n.mu.Lock()
	defer n.mu.Unlock()
	if err != nil {
		n.notTill = now.Add(retry)
		n.log.Error("alert not delivered, will try again", "err", err.Error())
		return
	}
	for _, c := range due {
		c.it.sent, c.it.last = c.down, now
	}
}

// Send posts one message now.
func (n *Notifier) Send(ctx context.Context, text string) error {
	body, contentType := n.payload(n.name + "\n" + text)
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, n.url.String(), bytes.NewReader(body))
	if err != nil {
		return errors.New("bad webhook address")
	}
	req.Header.Set("Content-Type", contentType)
	resp, err := n.hc.Do(req)
	if err != nil {
		var ue *url.Error
		if errors.As(err, &ue) { // its message has the address in it
			err = ue.Err
		}
		return err
	}
	defer resp.Body.Close()
	_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 64<<10))
	if resp.StatusCode < 200 || resp.StatusCode > 299 {
		return fmt.Errorf("the webhook answered %d", resp.StatusCode)
	}
	return nil
}

// payload speaks to Slack (and what copies it, such as Mattermost), Discord and ntfy.
func (n *Notifier) payload(text string) ([]byte, string) {
	var v any = map[string]string{"text": text}
	switch h := n.url.Hostname(); {
	case h == "ntfy.sh":
		return []byte(text), "text/plain; charset=utf-8"
	case h == "discord.com" || h == "discordapp.com" || strings.HasSuffix(h, ".discord.com"):
		v = map[string]any{"content": text, "allowed_mentions": map[string]any{"parse": []string{}}}
	}
	b, _ := json.Marshal(v)
	return b, "application/json"
}
