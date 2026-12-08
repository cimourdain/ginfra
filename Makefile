SHELL := /bin/bash

# ─── Inspector defaults ────────────────────────────────────────────────────────
INSPECTION ?=
OUTPUT  ?=
NAME    ?=
CONFIG  ?=
PROCESS ?=
SNAPSHOT ?=

# ─── Viewer defaults ──────────────────────────────────────────────────────────
VIEWER_PORT ?= 5173

# ─── S3 tests ─────────────────────────────────────────────────────────────────
# Pinned: later images need a LocalStack account and token
LOCALSTACK_IMAGE ?= localstack/localstack:3.4.0

.PHONY: help install inspect process view build lint format schema test-s3 build-inspector-exe build-viewer-lambda docs-dev docs-build

help:
	@printf "\nginfra — available targets\n\n"
	@printf "  make install              Install dependencies for all apps\n"
	@printf "  make inspect              Scan AWS and write snapshot (see variables below)\n"
	@printf "  make process SNAPSHOT=…   Build the processed result of a snapshot for the viewer\n"
	@printf "  make view                 Start the viewer dev server\n"
	@printf "  make build                Build core and the viewer for production\n"
	@printf "  make lint                 ESLint + Prettier check + type-check\n"
	@printf "  make format               Auto-format all files with Prettier\n"
	@printf "  make test-s3              Test the S3 sources against LocalStack (needs Docker)\n"
	@printf "  make build-inspector-exe  Build the inspector executable\n"
	@printf "  make build-viewer-lambda  Build the viewer Lambda zip\n"
	@printf "  make docs-dev             Serve the documentation site\n"
	@printf "  make docs-build           Build the documentation site\n"
	@printf "\nInspect variables (override on the command line):\n"
	@printf "  INSPECTION=myinspection   Inspection to run, a key of cloudProvidersInspections (default: \"default\")\n"
	@printf "  OUTPUT=path/to/out.json   Output snapshot file path\n"
	@printf "  NAME=my-snapshot          Snapshot name\n"
	@printf "  CONFIG=extra.json         Comma-separated extra config file paths\n"
	@printf "  PROCESS=1                 Also build the processed result for the viewer\n"
	@printf "\nExamples:\n"
	@printf "  make inspect\n"
	@printf "  make inspect INSPECTION=staging OUTPUT=data/snapshots/staging.json\n"
	@printf "  make view\n\n"

install:
	npm install
	cd packages/core    && npm install && npm run build
	cd packages/inspector && npm install
	cd packages/viewer    && npm install

inspect:
	@cd packages/inspector && npm run dev -- scan \
	  $(if $(INSPECTION),--cloud-provider-inspection "$(INSPECTION)") \
	  $(if $(OUTPUT),--output "$(abspath $(OUTPUT))") \
	  $(if $(NAME),--name "$(NAME)") \
	  $(if $(CONFIG),--config-files-paths "$(CONFIG)") \
	  $(if $(PROCESS),--process)

process:
	$(if $(SNAPSHOT),,$(error SNAPSHOT=path/to/snapshot.json is required))
	@cd packages/inspector && npm run dev -- process "$(abspath $(SNAPSHOT))"

view:
	@echo "Starting viewer → http://localhost:$(VIEWER_PORT)"
	cd packages/viewer && npm run dev -- --port $(VIEWER_PORT)

build:
	cd packages/core    && npm run build
	cd packages/inspector && npm run build
	cd packages/viewer    && npm run build

lint:
	cd packages/core    && npm run lint && npm run format:check && npm run typecheck
	cd packages/inspector && npm run lint && npm run format:check && npm run typecheck
	cd packages/viewer    && npm run lint && npm run format:check && npm run typecheck

format:
	cd packages/core    && npm run format
	cd packages/inspector && npm run format
	cd packages/viewer    && npm run format

schema:
	cd packages/viewer && npm run generate:schema

build-inspector-exe:
	npm run build:inspector-exe

build-viewer-lambda:
	npm run build:viewer-lambda

docs-dev:
	npm run docs:dev

docs-build:
	npm run docs:build

# Starts LocalStack on a free local port, runs the S3 tests, then stops the container
test-s3:
	@set -e; \
	id=$$(docker run --rm -d -p 127.0.0.1::4566 -e SERVICES=s3 $(LOCALSTACK_IMAGE)); \
	trap 'docker stop "$$id" >/dev/null' EXIT; \
	port=$$(docker port "$$id" 4566/tcp | head -n 1 | sed 's/.*://'); \
	for i in $$(seq 60); do \
	  curl -sf "http://localhost:$$port/_localstack/health" >/dev/null && break; \
	  sleep 1; \
	done; \
	cd packages/viewer && AWS_ENDPOINT_URL_S3="http://s3.localhost.localstack.cloud:$$port" npm run test:s3
