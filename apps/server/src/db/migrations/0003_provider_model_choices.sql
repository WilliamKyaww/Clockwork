-- A model ID means nothing without its provider. When a provider is deleted,
-- clear the model chosen by agents and conversations that used it, so they
-- fall back to the default model instead of asking another provider for a
-- model it may not have. (The foreign keys already set provider_id to NULL.)
CREATE TRIGGER providers_clear_model_choices
BEFORE DELETE ON providers
BEGIN
  UPDATE agents SET model_id = NULL WHERE provider_id = OLD.id;
  UPDATE conversations SET model_id = NULL WHERE provider_id = OLD.id;
END;
