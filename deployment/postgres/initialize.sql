\getenv app_password OVERDOT_DB_PASSWORD
CREATE ROLE overdot_app LOGIN PASSWORD :'app_password';
SELECT format('ALTER DATABASE %I OWNER TO overdot_app',current_database()) \gexec
SELECT format('REVOKE CONNECT ON DATABASE %I FROM PUBLIC',current_database()) \gexec
