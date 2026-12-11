import { StorageError } from '../storage/types.ts';
type BrowserOptions = { preferEphemeralSession: boolean; browserPackage?: string };
type Result = { type: string; url?: string };
export function createIsolatedAuthBrowser(deps: {
 platform: string;
 isolatedBrowserPackage(): Promise<string | null>;
 open(url: string, redirect: string, options: BrowserOptions): Promise<Result>;
}) {
 return async (url: string, redirect: string): Promise<Result> => {
  let browserPackage: string | undefined;
  if (deps.platform === 'android') {
   try { browserPackage = await deps.isolatedBrowserPackage() ?? undefined; } catch { /* Fail closed below. */ }
   if (!browserPackage) throw new StorageError('validation', '다른 계정으로 로그인하려면 Chrome을 최신 버전으로 업데이트한 뒤 다시 시도해 주세요.');
  }
  return deps.open(url, redirect, { preferEphemeralSession: true, ...(browserPackage ? { browserPackage } : {}) });
 };
}
