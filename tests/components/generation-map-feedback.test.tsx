import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { processColor } from 'react-native';
import { TargetVisibilityButton } from '../../src/features/course-generation/TargetVisibilityButton';
import { GenerationIcon } from '../../src/features/course-generation/GenerationIcon';
import { Icon } from '../../src/components/ui/Icon';
import { ThemeProvider } from '../../src/theme/ThemeProvider';
import { colors, darkColors } from '../../src/theme/tokens';

test('map eye states use readable theme colors in light and dark modes and preserve toggling', async () => {
 const change=jest.fn();const view=await render(<ThemeProvider palette={darkColors}><TargetVisibilityButton checked onChange={change} testID="eye"/></ThemeProvider>);
 expect(screen.getByTestId('target-visibility-image').props.tintColor).toBe(processColor(darkColors.text));
 await fireEvent.press(screen.getByTestId('eye'));expect(change).toHaveBeenCalledWith(false);
 await view.rerender(<ThemeProvider palette={colors}><TargetVisibilityButton checked={false} onChange={change} testID="eye"/></ThemeProvider>);
 expect(screen.getByTestId('target-visibility-image').props.tintColor).toBe(processColor(colors.text));
 expect(screen.getByTestId('eye')).not.toBeChecked();
});
test('map selection action actually forwards its orange color to the non-shape SVG image', async()=>{
 await render(<GenerationIcon name="mapPin" color={darkColors.action}/>);
 expect(screen.getByTestId('generation-icon-mapPin').props.tintColor).toBe(processColor(darkColors.action));
});
test.each(['switchOn','switchOff'] as const)('%s thumb stays vertically centered in a native track',async name=>{
 await render(<Icon name={name}/>);
 const flat=require('react-native').StyleSheet.flatten;
 const track=flat(screen.getByTestId(`icon-${name}`).props.style),thumb=flat(screen.getByTestId('switch-thumb').props.style);
 expect(track.justifyContent).toBe('center');
 expect(track.alignItems).toBe(name==='switchOn'?'flex-end':'flex-start');
 expect(track.paddingHorizontal).toBe(3);expect(thumb.position).toBeUndefined();
 expect(thumb.height).toBeLessThan(track.height);expect(thumb.width).toBe(thumb.height);
});
