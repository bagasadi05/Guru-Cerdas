-- =============================================================================
-- Migration: 20261203134500_reconcile_user_settings_fonnte_config.sql
-- Date     : 2026-12-03
-- Purpose  : Reconcile pre-existing live column public.user_settings.fonnte_config
--            (jsonb, populated on live DB) so repo migrations match live schema
--            and `npm run audit:schema` passes without phantom column drift.
-- =============================================================================

ALTER TABLE public.user_settings
    ADD COLUMN IF NOT EXISTS fonnte_config jsonb;
