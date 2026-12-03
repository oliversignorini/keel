#!/usr/bin/env bash
# Rebuilds every generated file. dependabot-ci.yml runs this and fails the PR
# if the tree changes, so a dependency bump cannot merge a stale spec or client.
set -euo pipefail
(cd apps/api && uv run --frozen python ../../scripts/merge_openapi.py)
pnpm --dir packages/api-client generate
