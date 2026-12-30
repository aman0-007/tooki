# Security

Tooki guards other people's APIs, so please tell me when you find a way past it.

## Report a problem

**Please do not put the details in a public issue.** Use the
[private report form](https://github.com/aman0-007/tooki/security/advisories/new) instead. Only the maintainer sees it.

If the form is not there, [open an issue](https://github.com/aman0-007/tooki/issues/new) that says only that you found a
security problem, and we will agree on a private way to talk.

It helps to include:

- the version or commit, and how you run it (`docker-compose.yml` or `docker-compose.prod.yml`)
- the steps or a request that shows it
- what someone could do with it

Please leave real keys, passwords and other people's data out, and only test on a Tooki you run yourself.

## What happens next

This is a small project run in spare time, so there is no promised answer time and no reward. You get a reply as soon as
possible. Once it is fixed, it is published with the version that has the fix, and with your name if you like.

## Which versions get fixes

The newest [release](https://github.com/aman0-007/tooki/releases) and `main`. Older versions are not patched, so please update.

## What counts

For example:

- reaching a backend without a valid key, or with a key for another door
- seeing or changing another workspace's doors, keys or logs
- getting around rate limits, the shield or the block on private addresses
- finding keys, passwords or backend credentials in logs, answers or backups

Already known, and not a report:

- A flood big enough to fill the network. That needs help further upstream.
- The demo's settings, such as a key shown on purpose or plain `http://localhost`.
- Anything that needs control of the server or its `.env` file first.

What was checked so far is in the [security review](docs/REVIEW.md). It was done within the project, not by an outside firm.
