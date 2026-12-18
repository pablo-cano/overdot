alter table organization add column logo jsonb
  check (logo is null or (jsonb_typeof(logo) = 'object' and octet_length(logo::text) <= 256));
