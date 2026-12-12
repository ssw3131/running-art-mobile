// Distance modal validation and accessible slider interactions.
import React, { useState } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { PanResponder } from 'react-native';
import { GenerationDistanceInput } from '../../src/features/course-generation/GenerationDistanceInput';
jest.mock('expo-router', () => ({ useFocusEffect: (effect: any) => require('react').useEffect(effect, [effect]) }));
function Distance() { const [value,setValue]=useState(5); return <GenerationDistanceInput value={value} onChange={setValue} />; }

test('extended distance rejects invalid text, applies 20 and cancel preserves selection', async () => {
  await render(<Distance />);
  await fireEvent.press(screen.getByTestId('distance-more'));
  for (const text of ['', '21', '10', '11.5', 'abc']) {
    await fireEvent.changeText(screen.getByTestId('distance-input'),text);
    await fireEvent.press(screen.getByTestId('distance-apply'));
    expect(screen.getByText('11~20km 사이의 정수를 입력해 주세요.')).toBeVisible();
    expect(screen.getByTestId('distance-value')).toHaveTextContent('5 km');
  }
  await fireEvent.changeText(screen.getByTestId('distance-input'),'20');
  await fireEvent.press(screen.getByTestId('distance-apply'));
  expect(screen.getByTestId('distance-value')).toHaveTextContent('20 km');
  await fireEvent.press(screen.getByTestId('distance-more'));
  await fireEvent.changeText(screen.getByTestId('distance-input'),'15');
  await fireEvent.press(screen.getByTestId('distance-cancel'));
  expect(screen.getByTestId('distance-value')).toHaveTextContent('20 km');
  await fireEvent.press(screen.getByTestId('distance-3'));
  expect(screen.getByTestId('distance-value')).toHaveTextContent('3 km');
});
test('slider supports accessible increments without exceeding its range', async () => {
  await render(<Distance />);
  await fireEvent(screen.getByTestId('distance-slider'),'accessibilityAction',{nativeEvent:{actionName:'increment'}});
  expect(screen.getByTestId('distance-value')).toHaveTextContent('6 km');
  await fireEvent.press(screen.getByTestId('distance-10'));
  await fireEvent(screen.getByTestId('distance-slider'),'accessibilityAction',{nativeEvent:{actionName:'increment'}});
  expect(screen.getByTestId('distance-value')).toHaveTextContent('10 km');
});

test('vertical scrolling preserves distance while horizontal dragging and taps adjust it', async () => {
  const creation = jest.spyOn(PanResponder, 'create');
  try {
    await render(<Distance />);
    const gesture = creation.mock.calls.at(-1)![0];
    const event = (x: number) => ({ nativeEvent: { locationX: x } }) as any;
    const movement = (dx: number, dy: number) => ({ dx, dy }) as any;
    await fireEvent.press(screen.getByTestId('distance-3'));
    await act(() => gesture.onPanResponderGrant!(event(150), movement(0, 0)));
    expect(screen.getByTestId('distance-value')).toHaveTextContent('3 km');
    await act(() => gesture.onPanResponderMove!(event(150), movement(0, 100)));
    await act(() => gesture.onPanResponderRelease!(event(150), movement(0, 100)));
    expect(screen.getByTestId('distance-value')).toHaveTextContent('3 km');
    await act(() => gesture.onPanResponderGrant!(event(30), movement(0, 0)));
    await act(() => gesture.onPanResponderMove!(event(300), movement(270, 1)));
    await act(() => gesture.onPanResponderRelease!(event(300), movement(270, 1)));
    expect(screen.getByTestId('distance-value')).toHaveTextContent('10 km');
    await act(() => gesture.onPanResponderGrant!(event(0), movement(0, 0)));
    await act(() => gesture.onPanResponderRelease!(event(0), movement(0, 0)));
    expect(screen.getByTestId('distance-value')).toHaveTextContent('1 km');
  } finally { creation.mockRestore(); }
});


test.each([
  { start: 0, lastMove: 267, end: 300, intermediate: 9, final: 10 },
  { start: 300, lastMove: 33, end: 0, intermediate: 2, final: 1 },
])('release uses the endpoint when the last move only reached $intermediate km', async ({ start, lastMove, end, intermediate, final }) => {
  const creation = jest.spyOn(PanResponder, 'create');
  try {
    await render(<Distance />);
    const gesture = creation.mock.calls.at(-1)![0];
    const event = (x: number) => ({ nativeEvent: { locationX: x } }) as any;
    const movement = { dx: lastMove - start, dy: 0 } as any;
    await act(() => gesture.onPanResponderGrant!(event(start), { dx: 0, dy: 0 } as any));
    await act(() => gesture.onPanResponderMove!(event(lastMove), movement));
    expect(screen.getByTestId('distance-value')).toHaveTextContent(`${intermediate} km`);
    // Native PanResponder does not update gesture.dx on touch release.
    await act(() => gesture.onPanResponderRelease!(event(end), movement));
    expect(screen.getByTestId('distance-value')).toHaveTextContent(`${final} km`);
  } finally { creation.mockRestore(); }
});


test('thumb moves continuously within the same kilometre while parent updates are deduplicated',async()=>{
 const creation=jest.spyOn(PanResponder,'create'),change=jest.fn();
 try{
  await render(<GenerationDistanceInput value={1} onChange={change}/>);
  const gesture=creation.mock.calls.at(-1)![0],event=(x:number)=>({nativeEvent:{locationX:x,pageX:x+100}}) as any;
  await act(()=>gesture.onPanResponderGrant!(event(0),{dx:0,dy:0} as any));
  await act(()=>gesture.onPanResponderMove!(event(150),{dx:150,dy:0} as any));
  expect(screen.getByTestId('distance-thumb')).toHaveStyle({left:'50%'});
  await act(()=>gesture.onPanResponderMove!(event(153),{dx:153,dy:0} as any));
  expect(screen.getByTestId('distance-thumb')).toHaveStyle({left:'51%'});
  expect(change).toHaveBeenCalledTimes(1);expect(change).toHaveBeenCalledWith(6);
  // A child-relative locationX must not jump the value on release.
  await act(()=>gesture.onPanResponderRelease!({nativeEvent:{locationX:2,pageX:400}} as any,{dx:153,dy:0} as any));
  expect(change).toHaveBeenLastCalledWith(10);
 }finally{creation.mockRestore();}
});
