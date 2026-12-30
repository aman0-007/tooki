# Contributing

Thank you for helping. Bug reports, ideas, fixes and better wording are all welcome.

## Report a bug or share an idea

[Open an issue](https://github.com/aman0-007/tooki/issues/new). For a bug, say what you did, what you expected and what
happened, with your version and the output of `docker compose logs gateway` if it helps. **Remove keys and passwords first.**

Found a security problem? Do not open an issue with the details. See [SECURITY.md](SECURITY.md).

## Change something

For anything larger than a small fix, open an issue first, so you do not spend time on something that will not fit.

1. Fork the repository and make a branch from `main`.
2. Set it up as in [Work on it](README.md#work-on-it).
3. Make the change. Add a test if it fixes a bug or adds a rule.
4. Run the checks:

   ```bash
   make lint
   make test       # no database needed
   make test-all   # everything; needs `make up`
   ```

5. Open a pull request that says what changes for the person using Tooki. Add a picture if the dashboard looks different.

GitHub runs every check again, along with the production setup.

## Good to know

- **Keep it small.** One change per pull request, and no new package when a few lines will do.
- **Database:** add a new migration with `make migrate-create name=...`. Never change one that has been released.
- **API:** change [`docs/openapi.yaml`](docs/openapi.yaml) first, then run `npm run gen:api` in `frontend/`.
- **Look and wording:** follow the [design rules](docs/DESIGN.md). Write in plain words, and check light, dark and a phone.
- **README:** if a command or setting changes, change it there too.

Your work is shared under the same [MIT licence](LICENSE) as the rest.
