#!/bin/sh
# Sandbox/dev launcher: makes apps/api/.env authoritative for DATABASE_URL
# because the sandbox exports a global DATABASE_URL that would win.
cd "$(dirname "$0")/.."
export DATABASE_URL="file:$(pwd)/prisma/db/sqlite/dev.db"
exec npx nest start --watch
