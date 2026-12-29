// Package clientip resolves the address a request really came from. Both
// planes use it, so TRUSTED_PROXIES means the same thing everywhere.
package clientip

import (
	"net"
	"net/http"
	"net/netip"
	"strings"
)

// InAny reports whether ip is in one of the prefixes.
func InAny(ps []netip.Prefix, ip netip.Addr) bool {
	for _, p := range ps {
		if p.Contains(ip) {
			return true
		}
	}
	return false
}

// Peer parses the IP out of a "host:port" address. Zero when it can't.
func Peer(addr string) netip.Addr {
	host, _, err := net.SplitHostPort(addr)
	if err != nil {
		host = addr
	}
	ip, err := netip.ParseAddr(host)
	if err != nil {
		return netip.Addr{}
	}
	return ip.Unmap()
}

// FromTrusted reports whether the connection itself comes from a trusted proxy.
func FromTrusted(r *http.Request, trusted []netip.Prefix) bool {
	p := Peer(r.RemoteAddr)
	return p.IsValid() && InAny(trusted, p)
}

// Resolve returns the connection IP, or the client address from
// X-Forwarded-For when the connection comes from a trusted proxy. The header
// is read right to left, skipping trusted proxies; spoofed left-hand entries
// are never reached.
func Resolve(r *http.Request, trusted []netip.Prefix) netip.Addr {
	peer := Peer(r.RemoteAddr)
	if !peer.IsValid() || !InAny(trusted, peer) {
		return peer
	}
	var hops []string
	for _, v := range r.Header.Values("X-Forwarded-For") {
		hops = append(hops, strings.Split(v, ",")...)
	}
	for i := len(hops) - 1; i >= 0; i-- {
		ip, err := netip.ParseAddr(strings.TrimSpace(hops[i]))
		if err != nil {
			return peer // malformed chain: don't guess
		}
		ip = ip.Unmap()
		if !InAny(trusted, ip) {
			return ip
		}
	}
	return peer
}

// LimitKey is the address limits are counted against: IPv6 clients are tracked
// per /64, since one subscriber normally owns a whole /64 and could otherwise
// rotate addresses.
func LimitKey(ip netip.Addr) netip.Addr {
	if ip.Is6() && !ip.Is4In6() {
		return netip.PrefixFrom(ip, 64).Masked().Addr()
	}
	return ip
}
