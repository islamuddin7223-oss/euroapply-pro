#!/bin/sh
set -eu
pg_restore --no-owner --exit-on-error -d "$2" "$1"
