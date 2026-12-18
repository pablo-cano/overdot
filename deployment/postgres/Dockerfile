FROM postgres:18.7-bookworm
COPY --chown=postgres:postgres --chmod=0444 initialize.sql /docker-entrypoint-initdb.d/10-overdot.sql
