import { Platform } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import RunDetailScreen from '../../src/app/runs/[id]';

const mockPush = jest.fn();
const mockGet = jest.fn(), mockPoints = jest.fn();
jest.mock('expo-router', () => ({
  router: { push: (...args: unknown[]) => mockPush(...args) },
  useFocusEffect: (effect: () => void) => require('react').useEffect(effect, [effect]),
  useLocalSearchParams: () => ({ id: 'legacy' }),
  Link: require('react-native').Text,
}));
jest.mock('../../src/features/auth/use-auth', () => ({ useAuth: () => ({ ready: true, account: { id: 'owner' } }) }));
jest.mock('../../src/modules/storage/database', () => ({ getStorage: async () => ({ runs: { get: mockGet, points: mockPoints } }) }));
jest.mock('../../src/features/running/RunPath', () => ({ __esModule: true, default: ({ points }: { points: unknown[] }) =>
  require('react').createElement(require('react-native').View, { testID: 'private-map', points }) }));
jest.mock('../../src/features/running/CompletedDetail', () => () => null);
jest.mock('../../src/features/service/ServiceTabLink', () => ({ ServiceTabLink: require('react-native').Text }));

test('a legacy completed record keeps its private path and image result without a public link', async () => {
  const originalOS = Platform.OS;
  Platform.OS = 'android';
  try {
    const privatePoints = [{ latitude: 37, longitude: 127, segment: 0 }];
    mockPoints.mockResolvedValue(privatePoints);
    mockGet.mockResolvedValue({ id:'legacy', status:'completed', activeMs:60000, distanceM:120, startedAt:0, checkpointAt:60000 });
    await render(<RunDetailScreen/>);
    expect((await screen.findByTestId('private-map')).props.points).toEqual(privatePoints);
    for (const id of ['run-share-link', 'run-share-copy', 'run-share-url', 'run-share-revoke', 'share-webpage'])
      expect(screen.queryByTestId(id)).toBeNull();
    expect(screen.getByTestId('run-delete')).toBeEnabled();
    await fireEvent.press(screen.getByTestId('run-result'));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/run-result', params: { id: 'legacy' } });
  } finally { Platform.OS = originalOS; }
});
