import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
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
