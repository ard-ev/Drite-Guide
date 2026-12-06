import { createClient } from 'jsr:@supabase/supabase-js@2';

// Signs a user in by username without ever revealing the account's email
// address to a caller who does not also know the password.

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') || '';
const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') || '';
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';

const INVALID_CREDENTIALS = {
  error: 'Invalid login credentials',
  code: 'invalid_credentials',
};

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json',
    },
  });
}

function normalizeUsername(value: unknown) {
  return String(value || '')
    .trim()
    .replace(/^@+/, '')
    .toLowerCase()
    .replace(/[^a-z0-9._]+/g, '')
    .slice(0, 30);
}

function getBearerToken(req: Request) {
  const authorization = req.headers.get('authorization') || '';
  const [, token] = authorization.match(/^Bearer\s+(.+)$/i) || [];
  return token || '';
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !SUPABASE_SERVICE_ROLE_KEY) {
    return jsonResponse(
      { error: 'Login is not configured.', code: 'login_not_configured' },
      500
    );
  }

  const requestKey = req.headers.get('apikey') || getBearerToken(req);

  if (requestKey !== SUPABASE_ANON_KEY) {
    return jsonResponse({ error: 'Unauthorized', code: 'unauthorized' }, 401);
  }

  const payload = await req.json().catch(() => null);
  const username = normalizeUsername(payload?.username);
  const password = String(payload?.password || '');

  if (!username || !password) {
    return jsonResponse(INVALID_CREDENTIALS, 400);
  }

  const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: profile, error: lookupError } = await admin
    .from('user_profile')
    .select('email')
    .eq('normalized_username', username)
    .limit(1)
    .maybeSingle();

  if (lookupError) {
    return jsonResponse({ error: 'Login failed.', code: 'login_failed' }, 500);
  }

  const email = String(profile?.email || '').trim().toLowerCase();

  if (!email) {
    // Same answer as a wrong password, so the endpoint does not reveal which
    // usernames exist.
    return jsonResponse(INVALID_CREDENTIALS, 400);
  }

  const forwardedFor = req.headers.get('x-forwarded-for');
  const authResponse = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_ANON_KEY,
      'Content-Type': 'application/json',
      ...(forwardedFor ? { 'X-Forwarded-For': forwardedFor } : {}),
    },
    body: JSON.stringify({ email, password }),
  });

  const authBody = await authResponse.json().catch(() => ({}));

  if (authResponse.ok && authBody?.access_token && authBody?.refresh_token) {
    return jsonResponse({
      session: {
        access_token: authBody.access_token,
        refresh_token: authBody.refresh_token,
      },
    });
  }

  const errorCode = String(authBody?.error_code || authBody?.code || '');
  const errorMessage = String(authBody?.msg || authBody?.error_description || authBody?.message || '');

  if (errorCode === 'email_not_confirmed' || /email not confirmed/i.test(errorMessage)) {
    // Supabase checks the password before the confirmation state, so the
    // caller has proven they own this account and may see its address in
    // order to resend the verification email.
    return jsonResponse(
      { error: 'Email not confirmed', code: 'email_not_confirmed', email },
      400
    );
  }

  if (authResponse.status === 429) {
    return jsonResponse(
      { error: 'Too many login attempts. Please try again later.', code: 'over_request_rate_limit' },
      429
    );
  }

  return jsonResponse(INVALID_CREDENTIALS, 400);
});
