#!/bin/bash
set -eu
cd "$(dirname "$0")"
docker compose --env-file .overdot.env stop
