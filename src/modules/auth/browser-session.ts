export type BrowserResult = { type: string; url?: string };
export type BrowserRequest = {
  choose: boolean;
  canLaunch(): boolean;
  launching(): void;
};
type Browsers = {
  preferredBrowserPackage?: string;
  defaultBrowserPackage?: string;
  browserPackages: string[];
  servicePackages: string[];
};

export function createAndroidAuthBrowser(deps: {
  isolatedBrowserPackage(): Promise<string | null>;
  browsers(): Promise<Browsers>;
  openTab(url: string, options: { browserPackage: string; preferEphemeralSession: boolean }): Promise<BrowserResult>;
  openExternal(url: string): Promise<unknown>;
  openChooser(url: string): Promise<void>;
}) {
  async function selectTab() {
    // The native probe already tries Android's preferred package first.
    const isolated = await deps.isolatedBrowserPackage().catch(() => null);
    if (isolated) return { browserPackage: isolated, preferEphemeralSession: true };
    const tabs = await deps.browsers().catch(() => null);
    if (!tabs) return null;
    const browserPackage = [tabs.preferredBrowserPackage, tabs.defaultBrowserPackage, ...tabs.browserPackages]
      .find(pkg => pkg && tabs.servicePackages.includes(pkg) && tabs.browserPackages.includes(pkg));
    return browserPackage ? { browserPackage, preferEphemeralSession: false } : null;
  }

  return async (url: string, _redirect: string, request: BrowserRequest): Promise<BrowserResult> => {
    const tab = request.choose ? null : await selectTab();
    if (!request.canLaunch()) return { type: 'interrupted' };
    request.launching();
    if (tab) {
      try {
        // 'opened' only acknowledges launch. Root Linking owns the callback.
        return await deps.openTab(url, tab);
      } catch {
        // A background transition or callback wins over a late native rejection.
        if (!request.canLaunch()) return { type: 'interrupted' };
      }
    }
    if (request.choose) await deps.openChooser(url);
    else await deps.openExternal(url);
    return { type: 'opened' };
  };
}

// One foreground deadline covers preparation, discovery and both launch paths.
// Once the user leaves RunPen, only a return without a redirect starts a timer.
export function createSignInAttempt(android: boolean, choose: boolean) {
  let done = false;
  let launched = false;
  let leftApp = false;
  let active = true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let resolve!: (result: BrowserResult) => void;
  const result = new Promise<BrowserResult>(accept => { resolve = accept; });
  const finish = (value: BrowserResult) => {
    if (done) return;
    done = true;
    clearTimeout(timer);
    resolve(value);
  };
  const deadline = () => {
    timer = setTimeout(() => finish({ type: 'timeout' }), 10_000);
  };
  if (android) deadline();
  return {
    result,
    finish,
    get done() { return done; },
    get waiting() { return launched && !done; },
    request: {
      choose,
      canLaunch: () => active && !done && !leftApp,
      launching: () => { launched = true; },
    },
    setActive(next: boolean) {
      if (!android || done || next === active) return;
      active = next;
      clearTimeout(timer);
      if (!active) {
        if (launched) leftApp = true;
      } else if (leftApp) {
        timer = setTimeout(() => finish({ type: 'no-return' }), 2_000);
      } else {
        deadline();
      }
    },
  };
}
