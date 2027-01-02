const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type, apikey, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const reply = (body: unknown, status = 403) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return reply({ ok: false, message: 'POST required' }, 405)
  return reply({
    ok: false,
    message: 'Chancellor and Vice Chancellor accounts are built-in, pre-provisioned accounts. Main Admin cannot create, replace, reset or manage these senior accounts.',
  }, 403)
})
