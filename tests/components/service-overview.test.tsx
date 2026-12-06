import { fireEvent, render, screen } from '@testing-library/react-native';
import ServiceAbout from '../../src/app/service-about';
import ServiceGuide from '../../src/app/service-guide';
import { openServiceTab } from '../../src/features/service/open-service-tab';

jest.mock('expo-router', () => ({ Stack: { Screen: () => null } }));
jest.mock('../../src/features/service/open-service-tab', () => ({ openServiceTab: jest.fn() }));
jest.mock('../../src/modules/map/use-map-transfer', () => ({ useMapTransfer: () => ({ allowed: false }) }));

test('service introduction uses four illustrations and keeps course creation reachable', async () => {
  await render(<ServiceAbout />);
  expect(screen.getByText('오늘은 어떤 그림을 달릴까요?')).toBeVisible();
  for (const artwork of ['route', 'badge', 'share', 'guidance']) {
    expect(screen.getByTestId('service-about-art-' + artwork)).toBeOnTheScreen();
  }
  expect(screen.queryByText('STEP 01')).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: '코스 생성하러 가기' }));
  expect(openServiceTab).toHaveBeenCalledWith('/route-lab');
});

test('guide pairs four steps with the app menu labels and keeps static map attribution', async () => {
  await render(<ServiceGuide />);
  for (const number of [1, 2, 3, 4]) expect(screen.getByText('STEP 0' + number)).toBeVisible();
  for (const artwork of ['recommendation', 'navigation', 'badge', 'share']) {
    expect(screen.getByTestId('service-guide-art-' + artwork)).toBeOnTheScreen();
  }
  expect(screen.getByText('추천 코스 → 실시간 러닝 시작하기')).toBeVisible();
  expect(screen.getByText('뱃지 보관함 → 도전 중')).toBeVisible();
  expect(screen.getByText('러닝 결과 → 공유 하기')).toBeVisible();
  expect(screen.getByRole('link', { name: '© MapTiler' })).toBeVisible();
  await fireEvent.press(screen.getByRole('button', { name: '코스 생성하러 가기' }));
  expect(openServiceTab).toHaveBeenCalledWith('/route-lab');
});
