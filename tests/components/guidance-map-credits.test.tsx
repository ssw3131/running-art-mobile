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

const initialPlan = process.env.EXPO_PUBLIC_MAPTILER_PLAN;

beforeEach(() => {
  delete process.env.EXPO_PUBLIC_MAPTILER_PLAN;
});

afterEach(() => {
  mockAllowed = true;
  if (initialPlan === undefined) delete process.env.EXPO_PUBLIC_MAPTILER_PLAN;
  else process.env.EXPO_PUBLIC_MAPTILER_PLAN = initialPlan;
  jest.restoreAllMocks();
});

test('a paid map shows only the compact info button and opens both attribution links', async () => {
  process.env.EXPO_PUBLIC_MAPTILER_PLAN = 'paid';
  const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  await render(<GuidanceMap route={route} state={state} creditsBottom={18} />);

  const info = screen.getByRole('button', { name: '지도 정보' });
  const footerStyle = StyleSheet.flatten(info.parent?.props.style);
  expect(footerStyle).toMatchObject({ bottom: 18 });
  expect(footerStyle.backgroundColor).toBeUndefined();
  expect(screen.getByTestId('guidance-map').props.attribution).toBe(false);
  expect(screen.queryAllByRole('link')).toHaveLength(0);
  expect(screen.queryByTestId('guidance-background')).toBeNull();

  await fireEvent.press(info);
  await fireEvent.press(screen.getByRole('link', { name: '© MapTiler' }));
  await fireEvent.press(screen.getByRole('link', { name: '© OpenStreetMap contributors' }));
  expect(open.mock.calls).toEqual([
    ['https://www.maptiler.com/copyright/'],
    ['https://www.openstreetmap.org/copyright'],
  ]);

  await fireEvent.press(screen.getByTestId('guidance-background'));
  expect(screen.queryByRole('link', { name: '© MapTiler' })).toBeNull();
  expect(screen.getByTestId('guidance-map').props.mapStyle.sources).toEqual({});
  await fireEvent.press(screen.getByRole('button', { name: '지도 정보' }));
  expect(screen.getByText('배경 지도 없이 경로 표시')).toBeVisible();
  await fireEvent.press(screen.getByRole('button', { name: '배경 켜기' }));
  expect(screen.getByTestId('guidance-map').props.mapStyle).toBe('https://example.com/map.json');
});

test('the default plan keeps a separate logo link and collapses the copyright links', async () => {
  const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  await render(<GuidanceMap route={route} state={state} />);

  await fireEvent.press(screen.getByRole('link', { name: 'MapTiler 홈페이지' }));
  expect(open).toHaveBeenCalledWith('https://www.maptiler.com/');
  expect(screen.getByRole('button', { name: '지도 정보' })).toBeVisible();
  expect(screen.queryByRole('link', { name: '© MapTiler' })).toBeNull();
});

test('a user without map consent sees the consent control and local route', async () => {
  mockAllowed = false;
  await render(<GuidanceMap route={route} state={state} />);

  expect(screen.getByText('지도 이용 동의')).toBeVisible();
  expect(screen.queryByRole('button', { name: '지도 정보' })).toBeNull();
  expect(screen.queryAllByRole('link')).toHaveLength(0);
  expect(screen.getByTestId('guidance-map').props.mapStyle.sources).toEqual({});
});
