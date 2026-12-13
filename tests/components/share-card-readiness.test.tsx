import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { ShareCard } from '../../src/features/achievements/ShareCard';

jest.mock('../../src/features/achievements/AchievementImage', () => ({ AchievementImage: (props: any) => require('react').createElement(require('react-native').View, { ...props, testID: 'card-image' }) }));
const content = { title: '하트 코스', outcome: '완주를 축하합니다.', nickname: '러너', date: '2026년 11월 8일', pathLabel: '계획 코스 윤곽', pathUri: 'data:image/svg+xml;base64,test', distance: '3.00 km', duration: '00:18:00', pace: '6:00' };
beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

test('waits for display, not merely image download, and reports ready only once', async () => {
  const ready = jest.fn(), error = jest.fn();
  const view = await render(<ShareCard content={content} format="card" canvasRef={null} onReady={ready} onError={error}/>);
  await fireEvent(view.root, 'layout', {});
  for (const image of screen.getAllByTestId('card-image')) await fireEvent(image, 'load', {});
  expect(ready).not.toHaveBeenCalled();
  for (const image of screen.getAllByTestId('card-image')) await fireEvent(image, 'display');
  expect(ready).toHaveBeenCalledTimes(1);
  await fireEvent(screen.getAllByTestId('card-image')[0], 'display');
  await act(() => jest.advanceTimersByTime(15000));
  expect(ready).toHaveBeenCalledTimes(1); expect(error).not.toHaveBeenCalled();
});

test('a failed/late asset cannot enable capture; a remount retries every asset', async () => {
  const ready = jest.fn(), error = jest.fn();
  const view = await render(<ShareCard key="first" content={content} format="card" canvasRef={null} onReady={ready} onError={error}/>);
  await fireEvent(view.root, 'layout', {});
  await fireEvent(screen.getAllByTestId('card-image')[0], 'error', {});
  for (const image of screen.getAllByTestId('card-image')) await fireEvent(image, 'display');
  expect(error).toHaveBeenCalledTimes(1); expect(ready).not.toHaveBeenCalled();
  await view.rerender(<ShareCard key="retry" content={content} format="card" canvasRef={null} onReady={ready} onError={error}/>);
  await fireEvent(view.root, 'layout', {});
  for (const image of screen.getAllByTestId('card-image')) await fireEvent(image, 'display');
  expect(ready).toHaveBeenCalledTimes(1);
});

test('an asset that never responds exposes retry instead of leaving sharing locked forever', async () => {
  const error = jest.fn();
  await render(<ShareCard content={content} format="story" canvasRef={null} onReady={jest.fn()} onError={error}/>);
  await act(() => jest.advanceTimersByTime(15000));
  expect(error).toHaveBeenCalledTimes(1);
});

test('square export waits for both transparent brand layers to display', async () => {
  const ready = jest.fn(), error = jest.fn();
  const view = await render(<ShareCard content={content} format="square" canvasRef={null} onReady={ready} onError={error}/>);
  await fireEvent(view.root, 'layout', {});
  const images = screen.getAllByTestId('card-image');
  const runner = images.find(image => image.props.source === require('../../assets/achievements/brand-runner.png'))!;
  expect(runner).toBeDefined();
  for (const image of images.filter(image => image !== runner)) await fireEvent(image, 'display');
  expect(ready).not.toHaveBeenCalled();
  await fireEvent(runner, 'display');
  expect(ready).toHaveBeenCalledTimes(1);
  expect(error).not.toHaveBeenCalled();
});

test.each(['story','square'] as const)('exports the owned outline and three statistics without hidden identity fields in %s',async format=>{
 const view=await render(<ShareCard content={{...content,nickname:null,date:null}} format={format} canvasRef={null} onReady={jest.fn()} onError={jest.fn()}/>);
 expect(view.getByText('3.00 km')).toBeVisible();
 expect(view.getByText('18:00')).toBeVisible();
 expect(view.getByText('6:00')).toBeVisible();
 expect(view.queryByText('러너님')).toBeNull();
 expect(view.queryByText('2026년 11월 8일')).toBeNull();
 expect(view.getAllByTestId('card-image')).toHaveLength(4);
 expect(view.getAllByTestId('card-image').map(img=>img.props.source.uri)).toContain(content.pathUri);
});


test('capture stays locked until course outline and actual badge pixels display',async()=>{
 const ready=jest.fn();const view=await render(<ShareCard content={{...content,badgeId:'heart'}} format="square" canvasRef={null} onReady={ready} onError={jest.fn()}/>);
 await fireEvent(view.root,'layout',{});
 const images=screen.getAllByTestId('card-image');
 const outline=images.find(image=>image.props.source.uri===content.pathUri)!;
 const badge=images.find(image=>image.props.source===require('../../assets/achievements/badges/heart.png'))!;
 for(const image of images.filter(image=>image!==outline&&image!==badge))await fireEvent(image,'display');
 expect(ready).not.toHaveBeenCalled();await fireEvent(outline,'display');expect(ready).not.toHaveBeenCalled();
 await fireEvent(badge,'display');expect(ready).toHaveBeenCalledTimes(1);
});


test('brand wordmark shows the full original Figma image without cropping',async()=>{
 await render(<ShareCard content={content} format="square" canvasRef={null} onReady={jest.fn()} onError={jest.fn()}/>);
 const brand=screen.getAllByTestId('card-image').find(image=>image.props.source===require('../../assets/achievements/brand-name.png'))!;
 expect(brand.props.contentFit).toBe('fill');expect(brand.props.contentPosition).toBe('bottom');
});


test.each(['square','story'] as const)('Figma logo retains both exact layer proportions in %s',async format=>{
 await render(<ShareCard content={content} format={format} canvasRef={null} onReady={jest.fn()} onError={jest.fn()}/>);
 const images=screen.getAllByTestId('card-image');const flat=require('react-native').StyleSheet.flatten;
 const runner=flat(images.find(image=>image.props.source===require('../../assets/achievements/brand-runner.png'))!.props.style);
 const brand=flat(images.find(image=>image.props.source===require('../../assets/achievements/brand-name.png'))!.props.style);
 expect(runner.width/brand.width).toBeCloseTo(88.61972045898438/125);
 expect(runner.height/brand.width).toBeCloseTo(44.30986022949219/125);
 expect(brand.height/brand.width).toBeCloseTo(31.690141677856445/125);
});
