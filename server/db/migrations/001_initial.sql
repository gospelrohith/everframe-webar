CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS citext;

CREATE TYPE gift_status AS ENUM ('draft', 'published', 'deactivated', 'archived');
CREATE TYPE media_kind AS ENUM ('target_original', 'target_set', 'video_original', 'video_delivery', 'poster', 'voice', 'surprise');
CREATE TYPE app_role AS ENUM ('admin');

CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email CITEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role app_role NOT NULL DEFAULT 'admin',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash CHAR(64) NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX sessions_active_by_token ON sessions(token_hash, expires_at);

CREATE TABLE gifts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id VARCHAR(32) NOT NULL UNIQUE CHECK (public_id ~ '^[A-Za-z0-9_-]{6,32}$'),
  recipient_name VARCHAR(160),
  sender_name VARCHAR(160),
  message TEXT,
  ending_message TEXT,
  theme VARCHAR(24) NOT NULL DEFAULT 'general',
  status gift_status NOT NULL DEFAULT 'draft',
  second_surprise_label VARCHAR(160),
  second_surprise_media_id UUID,
  created_by UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE media (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  gift_id UUID NOT NULL REFERENCES gifts(id) ON DELETE CASCADE,
  kind media_kind NOT NULL,
  object_key TEXT NOT NULL UNIQUE,
  public_url TEXT,
  content_type VARCHAR(127) NOT NULL,
  bytes BIGINT NOT NULL CHECK (bytes >= 0),
  width INTEGER CHECK (width > 0),
  height INTEGER CHECK (height > 0),
  duration_seconds NUMERIC(8,3) CHECK (duration_seconds >= 0),
  checksum_sha256 CHAR(64) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE gifts ADD CONSTRAINT gifts_second_surprise_media_fk FOREIGN KEY (second_surprise_media_id) REFERENCES media(id) ON DELETE SET NULL;

CREATE TABLE target_sets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  gift_id UUID NOT NULL REFERENCES gifts(id) ON DELETE CASCADE,
  compiled_media_id UUID NOT NULL REFERENCES media(id),
  source_fingerprint CHAR(64) NOT NULL,
  compiler_version VARCHAR(80) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(gift_id, source_fingerprint, compiler_version)
);

CREATE TABLE gift_targets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  gift_id UUID NOT NULL REFERENCES gifts(id) ON DELETE CASCADE,
  target_set_id UUID REFERENCES target_sets(id) ON DELETE SET NULL,
  target_index SMALLINT NOT NULL CHECK (target_index >= 0),
  target_original_media_id UUID NOT NULL REFERENCES media(id),
  video_delivery_media_id UUID NOT NULL REFERENCES media(id),
  poster_media_id UUID REFERENCES media(id),
  target_aspect_ratio NUMERIC(10,6) NOT NULL CHECK (target_aspect_ratio > 0),
  video_aspect_ratio NUMERIC(10,6) NOT NULL CHECK (video_aspect_ratio > 0),
  opening_x NUMERIC(10,6) NOT NULL DEFAULT 0,
  opening_y NUMERIC(10,6) NOT NULL DEFAULT 0,
  opening_width NUMERIC(10,6) NOT NULL CHECK (opening_width > 0 AND opening_width <= 1),
  opening_height NUMERIC(10,6) NOT NULL CHECK (opening_height > 0 AND opening_height <= 1),
  opening_rotation NUMERIC(10,6) NOT NULL DEFAULT 0,
  quality_grade CHAR(1) CHECK (quality_grade IN ('G', 'Y', 'R')),
  quality_report JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(gift_id, target_index)
);

CREATE TABLE target_video_variants (
  gift_target_id UUID NOT NULL REFERENCES gift_targets(id) ON DELETE CASCADE,
  media_id UUID NOT NULL REFERENCES media(id),
  PRIMARY KEY (gift_target_id, media_id)
);

CREATE TABLE analytics_events (
  id BIGSERIAL PRIMARY KEY,
  gift_id UUID NOT NULL REFERENCES gifts(id) ON DELETE CASCADE,
  event_name VARCHAR(32) NOT NULL CHECK (event_name IN ('gift_opened', 'camera_started', 'target_detected', 'video_started', 'video_completed', 'sound_enabled', 'ar_error')),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX analytics_events_by_gift_at ON analytics_events(gift_id, occurred_at DESC);

CREATE OR REPLACE FUNCTION touch_updated_at() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;
CREATE TRIGGER gifts_touch BEFORE UPDATE ON gifts FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE TRIGGER gift_targets_touch BEFORE UPDATE ON gift_targets FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
