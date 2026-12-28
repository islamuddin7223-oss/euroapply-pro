#!/bin/sh
set -eu
umask 077
pg_dump -Fc --no-owner -f "$1" "$DATABASE_URL"
