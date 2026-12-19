ALTER TYPE "agent_provider" ADD VALUE 'openrouter';
ALTER TABLE service_observation DROP CONSTRAINT service_observation_service_check;
ALTER TABLE service_observation ADD CONSTRAINT service_observation_service_check CHECK(service IN ('openai','anthropic','google','xai','openrouter','brave','github','mcp','postgresql','stripe','storage','voice','transcription','realtime','execution','notifications'));
