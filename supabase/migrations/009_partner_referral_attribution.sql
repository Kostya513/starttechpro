-- Partner referral identity and signup attribution
-- A partner owns one stable code; a new account may be attributed only once.

CREATE TABLE IF NOT EXISTS public.partner_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  referral_code text NOT NULL UNIQUE,
  commission_rate numeric(5,2) NOT NULL DEFAULT 20.00
    CHECK (commission_rate >= 0 AND commission_rate <= 100),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.partner_codes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.partner_codes FROM PUBLIC, anon, authenticated;

CREATE INDEX IF NOT EXISTS idx_partner_codes_active_code
  ON public.partner_codes(referral_code) WHERE is_active = true;

DROP TRIGGER IF EXISTS update_partner_codes_updated_at ON public.partner_codes;
CREATE TRIGGER update_partner_codes_updated_at
  BEFORE UPDATE ON public.partner_codes
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Serialize referral claims per referred account and enforce one attribution
-- regardless of whether it comes from signup metadata or the authenticated API.
CREATE OR REPLACE FUNCTION public.guard_single_partner_referral()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.referred_user_id::text, 0));

  IF NEW.partner_id = NEW.referred_user_id THEN
    RAISE EXCEPTION 'Self referrals are not allowed'
      USING ERRCODE = '23514';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.partner_referrals
    WHERE referred_user_id = NEW.referred_user_id
  ) THEN
    RAISE EXCEPTION 'User already has a partner referral'
      USING ERRCODE = '23505';
  END IF;

  -- A referral edge partner -> referred must not create a cycle.
  IF EXISTS (
    WITH RECURSIVE referral_chain(user_id) AS (
      SELECT referred_user_id
      FROM public.partner_referrals
      WHERE partner_id = NEW.referred_user_id
      UNION
      SELECT r.referred_user_id
      FROM public.partner_referrals r
      INNER JOIN referral_chain chain ON r.partner_id = chain.user_id
    )
    SELECT 1 FROM referral_chain WHERE user_id = NEW.partner_id
  ) THEN
    RAISE EXCEPTION 'Referral cycle is not allowed'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS enforce_single_partner_referral ON public.partner_referrals;
CREATE TRIGGER enforce_single_partner_referral
  BEFORE INSERT ON public.partner_referrals
  FOR EACH ROW EXECUTE FUNCTION public.guard_single_partner_referral();

CREATE OR REPLACE FUNCTION public.handle_new_user_referral()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_code text;
  v_partner_id uuid;
  v_rate numeric(5,2);
BEGIN
  v_code := NULLIF(trim(NEW.raw_user_meta_data ->> 'referral_code'), '');
  IF v_code IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT partner_id, commission_rate
    INTO v_partner_id, v_rate
  FROM public.partner_codes
  WHERE referral_code = v_code AND is_active = true;

  IF v_partner_id IS NULL OR v_partner_id = NEW.id THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.partner_referrals (
    partner_id, referred_user_id, commission_rate, referral_code,
    lifetime_earnings, status
  ) VALUES (
    v_partner_id, NEW.id, v_rate, v_code, 0, 'active'
  )
  ON CONFLICT (partner_id, referred_user_id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created_referral ON auth.users;
CREATE TRIGGER on_auth_user_created_referral
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user_referral();
