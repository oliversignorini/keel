#!/usr/bin/env bash
# Rebuilds every generated file. Commit the result: ci.yml's `contracts` and
# `api-client-generation` jobs fail when the spec or the client is stale.
set -euo pipefail
(cd apps/api && uv run --frozen python ../../scripts/merge_openapi.py)
pnpm --dir packages/api-client generate
