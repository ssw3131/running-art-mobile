import { act, render, screen } from '@testing-library/react-native';
import MapSurface from '../../src/modules/map/MapSurface';
import { mapTransfer } from '../../src/modules/map/transfer-consent';
import { homeThumbnail } from '../../src/features/service/home-thumbnail';
const mockImage = jest.fn();
jest.mock('@maplibre/maplibre-react-native', () => {
  const { View } = require('react-native');
  return { Map: View, Camera: View, GeoJSONSource: View, Layer: View, Marker: View,
    StaticMapImageManager: {createImage: (...args: unknown[]) => mockImage(...args)} };
});
const driver = {read: () => null, write() {}, native() {}};
const url = 'https://api.maptiler.com/maps/streets-v2/style.json?key=test';
test('native map gets a local source-less style before opt-in and immediately after withdrawal', async () => {
  mapTransfer.bind('tester', driver, false);
  await render(<MapSurface styleUrl={url} position={null}/>);
  expect(screen.getByTestId('native-map').props.mapStyle.sources).toEqual({});
  await act(() => mapTransfer.decide(mapTransfer.snapshot(), false));
  expect(screen.getByTestId('native-map').props.mapStyle.sources).toEqual({});
  await act(() => mapTransfer.decide(mapTransfer.snapshot(), true));
  expect(screen.getByTestId('native-map').props.mapStyle.sources).toEqual({});
  await act(() => mapTransfer.bind('tester', driver, true));
  expect(screen.getByTestId('native-map').props.mapStyle).toContain('api.maptiler.com');
  await act(() => mapTransfer.bind('tester', driver, false));
  expect(screen.getByTestId('native-map').props.mapStyle.sources).toEqual({});
  await act(() => mapTransfer.decide(mapTransfer.snapshot(), false));
  expect(screen.getByTestId('native-map').props.mapStyle.sources).toEqual({});
});
test('withdrawing during a thumbnail style lookup cancels its queued native snapshot', async () => {
  const paths: [number,number][][] = [[[127,37],[127.01,37.01]]];
  const original=global.fetch;
  let finish!: (value: Response) => void;
  const send=jest.fn(() => new Promise<Response>(resolve=>{finish=resolve;}));
  global.fetch=send;
  try {
    mapTransfer.bind('thumbnail', driver, true);
    await expect(homeThumbnail(paths,url)).rejects.toThrow();
    expect(send).toHaveBeenCalledTimes(0);
    mapTransfer.decide(mapTransfer.snapshot(),true);
    const active=homeThumbnail(paths,url);
    const queued=homeThumbnail([[[127,37],[127.02,37.02]]],url);
    await act(async()=>{});
    expect(send).toHaveBeenCalledTimes(1);
    mapTransfer.decide(mapTransfer.snapshot(),false);
    mapTransfer.decide(mapTransfer.snapshot(),true);
    finish({ok:true,json:async()=>({sources:{},layers:[]})} as Response);
    await Promise.all([expect(active).rejects.toThrow(),expect(queued).rejects.toThrow()]);
    expect(send).toHaveBeenCalledTimes(1);expect(mockImage).toHaveBeenCalledTimes(0);
  } finally {global.fetch=original;}
});
