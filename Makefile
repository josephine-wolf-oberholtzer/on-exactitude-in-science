DATASET_YEAR ?= 2026
DATASET_MONTH ?= 12
DATASET_DAY ?= 01
DATASET_TIMESTAMP := ${DATASET_YEAR}${DATASET_MONTH}${DATASET_DAY}
LIMIT ?= 10000

fetch-dataset:
	mkdir -p data/
	curl --fail https://data.discogs.com/?download=data%2F${DATASET_YEAR}%2Fdiscogs_${DATASET_TIMESTAMP}_artists.xml.gz > data/discogs_${DATASET_TIMESTAMP}_artists.xml.gz
	curl --fail https://data.discogs.com/?download=data%2F${DATASET_YEAR}%2Fdiscogs_${DATASET_TIMESTAMP}_labels.xml.gz > data/discogs_${DATASET_TIMESTAMP}_labels.xml.gz
	curl --fail https://data.discogs.com/?download=data%2F${DATASET_YEAR}%2Fdiscogs_${DATASET_TIMESTAMP}_masters.xml.gz > data/discogs_${DATASET_TIMESTAMP}_masters.xml.gz
	curl --fail https://data.discogs.com/?download=data%2F${DATASET_YEAR}%2Fdiscogs_${DATASET_TIMESTAMP}_releases.xml.gz > data/discogs_${DATASET_TIMESTAMP}_releases.xml.gz

build-backend:
	docker compose pull
	docker compose build

build-frontend:
	cd frontend && npm ci && npm run build

build: build-frontend build-backend

up-backend:
	docker compose up -d postgres backend

up-frontend:
	cd frontend && npm run dev

migrate:
	docker compose run --rm backend alembic upgrade head

up: up-backend migrate up-frontend

load:
	docker compose run --rm backend python -m maps load --path /data

load-subset:
	docker compose run --rm backend python -m maps load --path /data --limit ${LIMIT}

test-backend:
	cd backend && uv run pytest

test-frontend:
	cd frontend && npm test
