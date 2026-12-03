import { createClient } from '@supabase/supabase-js';
import { createRecordErasureHandler } from './handler.ts';

declare const Deno: { env: { get(name: string): string | undefined }; serve(handler: (request: Request) => Promise<Response>): void };
Deno.serve(async request => {
  const url = Deno.env.get('SUPABASE_URL'), key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'), anon = Deno.env.get('SUPABASE_ANON_KEY');
  if (!url || !key || !anon) return Response.json({ state: 'unavailable' }, { status: 503 });
  const deadline = AbortSignal.timeout(30000);
  const options = { auth: { persistSession: false, autoRefreshToken: false }, global: {
    fetch: (input: RequestInfo | URL, init?: RequestInit) => fetch(input, { ...init, signal: deadline }),
  } };
  const admin = createClient(url, key, options);
  return createRecordErasureHandler({
    async owner(token) {
      const { data, error } = await admin.auth.getUser(token);
      return error || data.user?.is_anonymous ? null : data.user?.id ?? null;
    },
    async files(token, kind, id) {
      const user = createClient(url, anon, { ...options, accessToken: async () => token });
      const { data, error } = await user.rpc('deleted_record_payloads', { p_kind: kind, p_id: id });
      if (error) throw error;
      return data;
    },
    async remove(paths) {
      const { error } = await admin.storage.from('personal-records').remove(paths);
      if (error) throw error;
    },
  })(request);
});
