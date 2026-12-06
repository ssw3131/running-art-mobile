import React from 'react';
import { Linking } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { useLocalSearchParams } from 'expo-router';
import ServicePolicy from '../../src/app/service-policy';

jest.mock('expo-router', () => ({ useLocalSearchParams: jest.fn() }));
jest.mock('react-native-webview', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return { WebView: ({ source, testID }: { source: { uri: string }; testID: string }) =>
    React.createElement(Text, { testID }, source.uri) };
});

test.each(['terms', 'privacy', 'location'])('opens the published %s document', async kind => {
  jest.mocked(useLocalSearchParams).mockReturnValue({ kind });
  await render(<ServicePolicy />);
  expect(screen.getByTestId('published-policy-' + kind)).toHaveTextContent('https://policies.alohalab.co.kr/' + kind);
});

test('opens account deletion in the system browser for the request and status flow', async () => {
  jest.mocked(useLocalSearchParams).mockReturnValue({ kind: 'delete-account' });
  const open = jest.spyOn(Linking, 'openURL').mockRejectedValueOnce(new Error('no browser')).mockResolvedValue(undefined);
  try {
    await render(<ServicePolicy />);
    expect(screen.queryByTestId('published-policy-delete-account')).toBeNull();
    expect(open).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByText('브라우저에서 신청·결과 조회'));
    expect(await screen.findByRole('alert')).toHaveTextContent('브라우저를 열 수 없어요. 다시 시도해 주세요.');
    await fireEvent.press(screen.getByText('브라우저에서 신청·결과 조회'));
    expect(open).toHaveBeenCalledWith('https://policies.alohalab.co.kr/delete-account');
    expect(screen.queryByRole('alert')).toBeNull();
  } finally {
    open.mockRestore();
  }
});
