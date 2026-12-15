import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Linking, StyleSheet } from 'react-native';
import GuidanceMap from '../../src/features/guidance/GuidanceMap';
import { createGuidance } from '../../src/modules/guidance/engine';
import type { Coordinate } from '../../src/modules/guidance/geometry';

let mockAllowed = true;
jest.mock('../../src/modules/map/use-map-transfer', () => ({
  useMapTransfer: () => ({ allowed: mockAllowed }),
}));
jest.mock('../../src/features/map/MapTransferControl', () => ({
  MapTransferControl: () => require('react').createElement(require('react-native').Text, null, '지도 이용 동의'),
}));
jest.mock('../../src/modules/map/config', () => ({
  mapStyleUrl: () => 'https://example.com/map.json',
  themedMapStyle: (url: string) => url,
}));
jest.mock('@maplibre/maplibre-react-native', () => {
  const { View } = require('react-native');
  return { Map: View, Camera: View, GeoJSONSource: View, Layer: View };
});

const route: Coordinate[] = [[127, 37], [127.001, 37.002]];
const state = createGuidance(route).snapshot();

afterEach(() => {
  mockAllowed = true;
  jest.restoreAllMocks();
});

test('online map credits remain linked without a full-width background', async () => {
  const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  await render(<GuidanceMap route={route} state={state} creditsBottom={18} />);

  const footer = screen.getByTestId('guidance-background').parent;
  expect(StyleSheet.flatten(footer?.props.style)).toMatchObject({ bottom: 18 });
  expect(StyleSheet.flatten(footer?.props.style).backgroundColor).toBeUndefined();
  expect(screen.getByTestId('guidance-map').props.attribution).toBe(false);

  await fireEvent.press(screen.getByRole('link', { name: 'MapTiler 홈페이지' }));
  await fireEvent.press(screen.getByRole('link', { name: '© MapTiler' }));
  await fireEvent.press(screen.getByRole('link', { name: '© OpenStreetMap contributors' }));
  expect(open.mock.calls).toEqual([
    ['https://www.maptiler.com/'],
    ['https://www.maptiler.com/copyright/'],
    ['https://www.openstreetmap.org/copyright'],
  ]);

  await fireEvent.press(screen.getByTestId('guidance-background'));
  expect(screen.queryByRole('link', { name: '© MapTiler' })).toBeNull();
  expect(screen.getByText('배경 지도 없이 경로 표시')).toBeVisible();
});

test('a user without map consent sees the consent control and local route', async () => {
  mockAllowed = false;
  await render(<GuidanceMap route={route} state={state} />);

  expect(screen.getByText('지도 이용 동의')).toBeVisible();
  expect(screen.queryByTestId('guidance-background')).toBeNull();
  expect(screen.queryByRole('link', { name: '© MapTiler' })).toBeNull();
  expect(screen.getByTestId('guidance-map').props.mapStyle.sources).toEqual({});
});
