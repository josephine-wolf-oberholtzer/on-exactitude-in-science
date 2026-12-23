# on-exactitude-in-science

A map of the musical world, after the Jorge Luis Borges story of the same name.

<img src="screenshot.png" />

This is an explorer for the [Discogs](https://www.discogs.com) database as a
graph.

Artists, releases, masters, tracks and companies are vertices, and the credits
that join them are edges.

Pick an entity and see its neighborhood, narrow it by genre, style, format,
country, label, role and year, and double-click through to another.

- `backend/`: FastAPI and PostgreSQL, with the loader for the Discogs dump
- `frontend/`: React, MUI and Redux Toolkit, with the graph drawn in three.js

## Data

The [Discogs monthly data dumps](https://data.discogs.com), which are
CC0-licensed: `artists`, `labels`, `masters` and `releases` XML files, loaded
into two tables, `vertices` and `edges`. The full December 2026 dump makes about
210 million vertices and 1 billion edges, about 215 GB in Postgres, and takes
about a day to load. `--limit` loads a subset.

## Run locally

You need Docker, [uv](https://docs.astral.sh/uv/) and Node.

```sh
make fetch-dataset   # fetch the Discogs dump into data/ (several GB)
make build-backend   # pull and build the images
make up-backend      # bring up Postgres, and the API on :9090
make migrate         # create the Postgres schema
make load-subset     # load LIMIT=10000 entities of each type
make up-frontend     # bring up the dev server on http://localhost:5173
```

`make up` is `up-backend`, `migrate` and `up-frontend` in one, for a database
that is loaded already.

`make load` loads everything, which is large: give
Docker plenty of memory and disk, and be prepared to wait most of a day.

Set `DATASET_YEAR`, `DATASET_MONTH` and
`DATASET_DAY` to fetch another month's dump, and `LIMIT` for a different sample.

`make build` builds the frontend bundle too, which the `frontend` container in
`docker-compose.yml` serves on :8080. The dev server proxies `/api` to the
backend.

## Tests

```sh
make test-backend    # needs Docker, for a throwaway Postgres
make test-frontend
```

## Linting and formatting

[pre-commit](https://pre-commit.com) runs Ruff on `backend/`, Biome on
`frontend/`, `uv lock`, [zizmor](https://github.com/zizmorcore/zizmor) on the
workflows and some general file checks. Install it once, and it runs on each
commit:

```sh
uv tool install pre-commit
pre-commit install
pre-commit run --all-files   # everything, not only what is staged
```

Type checking is not part of it: run `uv run mypy src tests` in `backend/` and
`npx tsc -b` in `frontend/`. See `frontend/README.md` for the frontend's own
scripts and for regenerating the API types.
