import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { GenerationLoadingModal } from '../../src/features/course-generation/GenerationLoadingModal';
test('generation overlay blocks until finished or cancelled without inventing a percentage', async () => {
 const cancel = jest.fn();
 await render(<GenerationLoadingModal visible onCancel={cancel} />);
 expect(screen.getByText('러닝아트를 그리고 있어요.')).toBeVisible();
 expect(screen.getByRole('progressbar')).not.toHaveProp('accessibilityValue');
 await fireEvent.press(screen.getByTestId('cancel-route'));
 expect(cancel).toHaveBeenCalledTimes(1);
 await screen.rerender(<GenerationLoadingModal visible={false} onCancel={cancel} />);
 expect(screen.queryByTestId('generation-loading-modal')).toBeNull();
});

test('dark loading dialog does not leave a white cancel button',async()=>{
 const {ThemeProvider}=require('../../src/theme/ThemeProvider');
 const {darkColors}=require('../../src/theme/tokens');
 await render(<ThemeProvider palette={darkColors}><GenerationLoadingModal visible onCancel={jest.fn()}/></ThemeProvider>);
 expect(screen.getByTestId('cancel-route')).toHaveStyle({backgroundColor:darkColors.surface,borderColor:darkColors.outline});
 expect(screen.getByText('취소')).toHaveStyle({color:darkColors.muted});
});

test('loading uses actual processing events rather than a timed invented stage',async()=>{
 const view=await render(<GenerationLoadingModal visible message="주변 도로를 확인하고 있어요." onCancel={jest.fn()}/>);
 expect(screen.getByTestId('generation-loading-message')).toHaveTextContent('주변 도로를 확인하고 있어요.');
 expect(screen.getByTestId('generation-running-character')).toBeVisible();
 await view.rerender(<GenerationLoadingModal visible message="추천 코스 5개를 비교하고 있어요." onCancel={jest.fn()}/>);
 expect(screen.getByTestId('generation-loading-message')).toHaveTextContent('추천 코스 5개를 비교하고 있어요.');
 expect(screen.getByRole('progressbar').props.accessibilityLabel).toBe('추천 코스 5개를 비교하고 있어요.');
 await view.rerender(<GenerationLoadingModal visible={false} onCancel={jest.fn()}/>);
 expect(screen.queryByTestId('generation-running-character')).toBeNull();
});


test('Figma poses advance every 65ms, loop and stop with reduced motion or hidden dialog', async () => {
 const { AccessibilityInfo } = require('react-native');
 jest.useFakeTimers();
 const preference = jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
 let changed: (value: boolean) => void = () => {};
 const remove = jest.fn();
 const listener = jest.spyOn(AccessibilityInfo, 'addEventListener').mockImplementation((_name: unknown, callback: unknown) => {
   changed = callback as (value: boolean) => void;
   return { remove };
 });
 try {
   const view = await render(<GenerationLoadingModal visible onCancel={jest.fn()} />);
   expect(screen.getByTestId('generation-runner-pose-0')).toHaveStyle({opacity:1});
   for (let pose = 1; pose < 8; pose++) {
     await act(async () => { jest.advanceTimersByTime(65); });
     expect(screen.getByTestId(`generation-runner-pose-${pose}`)).toHaveStyle({opacity:1});
     expect(screen.getByTestId(`generation-runner-pose-${pose-1}`)).toHaveStyle({opacity:0});
   }
   await act(async () => { jest.advanceTimersByTime(65); });
   expect(screen.getByTestId('generation-runner-pose-0')).toHaveStyle({opacity:1});
   await act(async () => { changed(true); });
   await act(async () => { jest.advanceTimersByTime(520); });
   expect(screen.getByTestId('generation-runner-pose-0')).toHaveStyle({opacity:1});
   await view.rerender(<GenerationLoadingModal visible={false} onCancel={jest.fn()} />);
   expect(screen.queryByTestId('generation-running-character')).toBeNull();
   await view.unmount();
   expect(remove).toHaveBeenCalled();
 } finally {
   preference.mockRestore(); listener.mockRestore(); jest.useRealTimers();
 }
});
