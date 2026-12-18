ALTER TABLE service_observation DROP CONSTRAINT service_observation_service_check;
ALTER TABLE service_observation ADD CONSTRAINT service_observation_service_check CHECK(service IN ('openai','anthropic','google','xai','brave','github','mcp','postgresql','stripe','storage','voice','transcription','realtime','execution','notifications'));
ALTER TABLE automation ADD COLUMN research_urls jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE automation ADD CONSTRAINT automation_research_scope CHECK(jsonb_typeof(research_urls) = 'array' AND jsonb_array_length(research_urls) <= 3 AND (research_urls = '[]'::jsonb OR (NOT include_knowledge AND max_children = 0 AND max_runs <= 10 AND missed = '{"kind":"skip"}'::jsonb)));
