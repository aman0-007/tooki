package clientip

import (
	"net/http/httptest"
	"net/netip"
	"testing"
)

func TestResolve(t *testing.T) {
	trusted := []netip.Prefix{netip.MustParsePrefix("10.0.0.0/8")}
	for _, c := range []struct{ peer, xff, want string }{
		{"1.1.1.1:5", "9.9.9.9", "1.1.1.1"},           // untrusted peer: header ignored
		{"10.0.0.1:5", "6.6.6.6, 9.9.9.9", "9.9.9.9"}, // spoofed left entry ignored
		{"10.0.0.1:5", "9.9.9.9, 10.0.0.2", "9.9.9.9"},
		{"10.0.0.1:5", "junk", "10.0.0.1"},
		{"10.0.0.1:5", "", "10.0.0.1"},
	} {
		r := httptest.NewRequest("GET", "/", nil)
		r.RemoteAddr = c.peer
		if c.xff != "" {
			r.Header.Set("X-Forwarded-For", c.xff)
		}
		if got := Resolve(r, trusted); got.String() != c.want {
			t.Errorf("%+v: got %s", c, got)
		}
	}
	if k := LimitKey(netip.MustParseAddr("2001:db8::1:2:3:4")); k.String() != "2001:db8::" {
		t.Errorf("limit key %s", k)
	}
}
