import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
export const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' };
export const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...cors, 'Content-Type': 'application/json' } });
// Returns a service-role client only if the caller is a signed-in admin/owner.
export async function requireAdmin(req: Request) {
  const url = Deno.env.get('SUPABASE_URL')!;
  const asUser = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });
  const { data } = await asUser.rpc('is_admin');
  if (data !== true) return null;
  return createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
}
