import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { MapTransferControl } from '../../src/features/map/MapTransferControl';
import { mapTransfer } from '../../src/modules/map/transfer-consent';
import { searchPlaces } from '../../src/modules/map/place-search';

test('viewing or dismissing the disclosure never enables requests; only the optional grant does', async () => {
  const driver = {read: () => null, write: jest.fn(), native: jest.fn()};
  mapTransfer.bind('member', driver);
  const original = global.fetch, send = jest.fn(async () => ({ok:true,json:async()=>({features:[]})} as Response));
  global.fetch = send as typeof fetch;
  const search = () => searchPlaces('공원',{lat:37,lng:127},'test',new AbortController().signal);
  try {
    await render(<MapTransferControl />);
    await fireEvent.press(screen.getByTestId('map-transfer-settings'));
    expect(screen.getByText('MapTiler 보안 목적 국외 제공 (선택)')).toBeVisible();
    await expect(search()).rejects.toThrow();expect(send).toHaveBeenCalledTimes(0);
    await fireEvent.press(screen.getByText('동의하지 않음'));
    await expect(search()).rejects.toThrow();expect(send).toHaveBeenCalledTimes(0);
    await fireEvent.press(screen.getByTestId('map-transfer-settings'));
    await fireEvent.press(screen.getByTestId('map-transfer-grant'));
    await search();expect(send).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByTestId('map-transfer-settings'));
    await fireEvent.press(screen.getByTestId('map-transfer-withdraw'));
    await expect(search()).rejects.toThrow();expect(send).toHaveBeenCalledTimes(1);
  } finally { global.fetch = original; await act(() => mapTransfer.suspend()); }
});
