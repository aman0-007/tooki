# How much Tooki handles

Measured on 30 December 2026 with `make loadtest DURATION=8s`, on one machine with 4 cores of an Intel Xeon at 2.1 GHz and
16 GB of memory. The gateway, PostgreSQL, Redis, the backend and the test itself all shared those 4 cores, so a gateway
with the machine to itself should do better. Every answer is about 1 KB.

| | Callers at once | Requests a second | Half within | 95% within | 99% within |
| --- | ---: | ---: | ---: | ---: | ---: |
| Straight to the backend, without Tooki | 64 | 58,096 | 0.8 ms | 3.2 ms | 5.0 ms |
| Through Tooki | 1 | 1,422 | 0.7 ms | 1.0 ms | 1.5 ms |
| Through Tooki | 16 | 6,287 | 2.2 ms | 5.3 ms | 7.9 ms |
| Through Tooki | 64 | 6,850 | 8.4 ms | 18.2 ms | 24.4 ms |
| Through Tooki | 150 | 6,589 | 21.8 ms | 37.2 ms | 46.8 ms |
| Answered from the cache | 64 | 9,462 | 6.2 ms | 12.7 ms | 17.4 ms |
| Turned away, over the limit | 64 | 18,596 | 2.9 ms | 8.1 ms | 11.9 ms |

- About **6,500 requests a second** is the ceiling here. More callers at once only wait longer; none got an error.
- A lone caller gets an answer in 0.7 ms, with the key check, rate limit and logging included.
- All 393,644 requests ended up in the request log. The gateway used about 36 MB of memory.

## What this doesn't tell you

- Each run is only seconds long, so it says nothing about days of traffic.
- The callers are in the same machine. HTTPS and the internet between you and your callers add their own time.
- Callers wait for their answer before asking again. A sudden rush of new callers behaves differently.
- The shield is told to let the test through, since all its calls come from one address.

`make loadtest` runs it on your machine, on a throwaway copy that is deleted afterwards.
