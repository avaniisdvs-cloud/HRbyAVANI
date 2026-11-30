-- Additive configuration only. No backfill or change to operational HR rows.
CREATE TABLE IF NOT EXISTS multi_country_setup_drafts (
  legal_entity_id uuid PRIMARY KEY REFERENCES legal_entities(id),
  tenant_id uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001',
  country varchar(2) NOT NULL CONSTRAINT multi_country_setup_drafts_country_check CHECK (country IN ('AE', 'IN')),
  effective_on date NOT NULL,
  settings jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
