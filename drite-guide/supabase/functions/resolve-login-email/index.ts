// Retired: this endpoint used to return the email address for any username,
// which let anyone holding the public app key collect every user's email.
// Username login now runs through `login-with-username`, which only signs in
// with the correct password and never returns the address.
//
// App versions before 3.0.4 still call this endpoint. Answering with no email
// makes them show "account not found" for username login; logging in with the
// email address keeps working there.

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

Deno.serve((req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  return new Response(JSON.stringify({ email: null, code: 'endpoint_retired' }), {
    status: 200,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
});
