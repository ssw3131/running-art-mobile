import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { LocationUseHost } from '../../src/features/map/LocationUseHost';
import { MapTransferControl } from '../../src/features/map/MapTransferControl';
import { guestAccess } from '../../src/modules/auth/guest-access';
import { locationConsent } from '../../src/modules/location-consent/runtime';
import { searchPlaces } from '../../src/modules/map/place-search';
import { mapTransfer, transferVersion } from '../../src/modules/map/transfer-consent';
import { startMapTransfer } from '../../src/modules/map/transfer-runtime';

const mockNative = jest.fn();
let mockAccount: { id: string } | null = null;
const mockReadReceipt = jest.fn();
const mockStatus = jest.fn();
jest.mock('expo-modules-core', () => ({
  ...jest.requireActual('expo-modules-core'),
  requireOptionalNativeModule: (name: string) => name === 'RunPenMapTransport'
    ? { setAllowed: (value: boolean) => mockNative(value) }
    : jest.requireActual('expo-modules-core').requireOptionalNativeModule(name),
}));
jest.mock('expo-secure-store', () => ({ getItem: () => mockReadReceipt() }));
jest.mock('expo/fetch', () => ({ fetch: jest.fn() }));
jest.mock('expo-crypto', () => ({ randomUUID: jest.fn() }));
jest.mock('@supabase/supabase-js', () => ({ createClient: jest.fn() }));
jest.mock('../../src/modules/auth/config', () => ({ authConfig: () => ({ url: 'https://local.invalid', key: 'test' }) }));
jest.mock('../../src/modules/location-consent/remote', () => ({ createLocationConsentRemote: () => ({ status: mockStatus }) }));
jest.mock('../../src/modules/storage/database', () => ({
  getStorage: async () => ({ locationConsent: { pending: async () => null, apply: async () => {} } }),
}));
jest.mock('../../src/modules/auth/runtime', () => ({
  authentication: { getSnapshot: () => ({ ready: true, account: mockAccount }), subscribe: () => () => {} },
  authClient: {
    rpc: async () => ({ data: { id: 'qa', body: '테스트용 위치 이용약관' } }),
    auth: { getSession: async () => ({ data: { session: { user: mockAccount, access_token: 'fixture' } } }) },
  },
}));

test('a real guest location refusal blocks the first search even with transfer consent; a new session cannot reuse the grant', async () => {
  const originalFetch = global.fetch;
  const send = jest.fn(async () => ({ok:true,json:async()=>({features:[]})} as Response));
  global.fetch = send as typeof fetch;
  guestAccess.enter();
  const stop = startMapTransfer();
  const search = () => searchPlaces('공원', { lat: 37, lng: 127 }, 'test', new AbortController().signal);
  try {
    await render(<><MapTransferControl /><LocationUseHost /></>);
    await fireEvent.press(screen.getByTestId('map-transfer-settings'));
    await fireEvent.press(screen.getByTestId('map-transfer-grant'));
    await expect(search()).rejects.toThrow();
    await fireEvent.press(screen.getByTestId('map-current-location-consent'));
    await fireEvent.press(await screen.findByTestId('location-use-cancel'));
    await expect(search()).rejects.toThrow();
    expect(send).not.toHaveBeenCalled();
    expect(mockNative).not.toHaveBeenCalledWith(true);
    await fireEvent.press(screen.getByTestId('map-current-location-consent'));
    await fireEvent.press(await screen.findByTestId('location-use-accept'));
    await waitFor(() => expect(mapTransfer.snapshot().allowed).toBe(true));
    await search();
    expect(send).toHaveBeenCalledTimes(1);

    let pending!: Promise<boolean>;
    await act(() => { pending = locationConsent.request('current'); });
    await expect(search()).rejects.toThrow();
    await act(() => { guestAccess.leave(); guestAccess.enter(); mapTransfer.decide(mapTransfer.snapshot(), true); });
    await fireEvent.press(await screen.findByTestId('location-use-accept'));
    expect(await pending).toBe(false);
    await expect(search()).rejects.toThrow();
    expect(send).toHaveBeenCalledTimes(1);
  } finally {
    await act(() => { stop(); guestAccess.leave(); });
    global.fetch = originalFetch;
  }
});

test('restored member transfer consent waits for the current-location receipt, independently of a valid running grant', async () => {
  mockAccount = { id: 'member' };
  const scope = (name: string, policy: string, state: string) => ({ scope: name, policy_id: policy, state, erasing: false });
  const receipt = (policy: string, state: string) => ({
    owner: 'member', policy: { id: 'latest', body: '약관' },
    scopes: [scope('running', 'latest', 'active'), scope('current', policy, state)],
  });
  mockReadReceipt.mockReturnValue(JSON.stringify({ subject: 'member', choice: 'granted', version: transferVersion, at: 1 }));
  mockNative.mockClear();
  const stop = startMapTransfer();
  try {
    expect(mapTransfer.snapshot()).toMatchObject({ choice: 'granted', allowed: false });
    for (const status of [receipt('old', 'active'), receipt('latest', 'revoked'), receipt('latest', 'paused')]) {
      mockStatus.mockResolvedValue(status);
      await locationConsent.refresh();
      expect(mockNative).not.toHaveBeenCalledWith(true);
    }
    mockStatus.mockResolvedValue(receipt('latest', 'active'));
    await locationConsent.refresh();
    expect(mapTransfer.snapshot().allowed).toBe(true);
    mockStatus.mockResolvedValue(receipt('latest', 'revoked'));
    await locationConsent.refresh();
    expect(mapTransfer.snapshot().allowed).toBe(false);
    expect(mockNative).toHaveBeenLastCalledWith(false);
  } finally { stop(); mockAccount = null; mockReadReceipt.mockReset(); }
});
