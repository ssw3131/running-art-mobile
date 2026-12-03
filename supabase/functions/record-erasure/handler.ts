type Kind = 'course' | 'run';
interface RecordErasureBackend {
  owner(token: string): Promise<string | null>;
  files(token: string, kind: Kind, id: string): Promise<string[]>;
  remove(paths: string[]): Promise<void>;
}
export function createRecordErasureHandler(backend: RecordErasureBackend) {
  return async (request: Request): Promise<Response> => {
    const reply = (status: number, state: string) => Response.json({ state }, { status, headers: { 'cache-control': 'no-store' } });
    if (request.method !== 'POST') return reply(405, 'method_not_allowed');
    const token = /^Bearer (\S+)$/i.exec(request.headers.get('authorization') ?? '')?.[1];
    if (!token) return reply(401, 'authentication_required');
    let body;
    try {
      const reader = request.body?.getReader();
      if (!reader) return reply(400, 'invalid_request');
      const decoder = new TextDecoder();
      let raw = '', size = 0;
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          size += value.byteLength;
          if (size > 512) { await reader.cancel(); return reply(400, 'invalid_request'); }
          raw += decoder.decode(value, { stream: true });
        }
      } finally { reader.releaseLock(); }
      body = JSON.parse(raw + decoder.decode());
    } catch { return reply(400, 'invalid_request'); }
    const { kind, id } = body ?? {};
    if ((kind !== 'course' && kind !== 'run') || typeof id !== 'string' || !/^[a-f0-9]{32}$/.test(id)) return reply(400, 'invalid_request');
    try {
      const owner = await backend.owner(token);
      if (!owner || !/^[a-f0-9-]{36}$/.test(owner)) return reply(401, 'authentication_required');
      const expected = new RegExp(`^${owner}/${kind}/${id}/[a-f0-9]{64}\\.json$`);
      for (let batch = 0; batch < 5; batch++) {
        const paths = await backend.files(token, kind, id);
        if (!Array.isArray(paths) || paths.length > 100 || paths.some(path => typeof path !== 'string' || !expected.test(path))) throw Error('Invalid record path');
        if (!paths.length) return reply(200, 'deleted');
        await backend.remove(paths);
      }
      return reply(202, 'deleting');
    } catch { return reply(503, 'retry_required'); }
  };
}
