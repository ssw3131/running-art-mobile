import React from 'react';
import { StyleSheet } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { ThemeProvider } from '../../src/theme/ThemeProvider';
import { colors, darkColors } from '../../src/theme/tokens';
import { HomeBadgeChallenge } from '../../src/features/service/HomeBadges';
import ServiceInfo from '../../src/app/service-info';
import ServiceGuide from '../../src/app/service-guide';
import { BadgeImage } from '../../src/features/achievements/BadgeImage';
import { badgeProgress } from '../../src/modules/achievements/catalog';
import { recommendHomeBadge } from '../../src/modules/home/recommendation';

const mockPush=jest.fn();
jest.mock('expo-router',()=>({Stack:{Screen:()=>null},router:{push:(...args:any[])=>mockPush(...args)}}));
jest.mock('../../src/modules/map/use-map-transfer',()=>({useMapTransfer:()=>({allowed:false})}));
const theme=(dark:boolean,children:React.ReactNode)=><ThemeProvider palette={dark?darkColors:colors}>{children}</ThemeProvider>;
function luminance(hex:string){const rgb=hex.slice(1).match(/../g)!.slice(0,3).map(v=>parseInt(v,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722;}
function readable(background:any,text:any){const bg=StyleSheet.flatten(background.props.style).backgroundColor,fg=StyleSheet.flatten(text.props.style).color;expect(luminance(bg)).toBeLessThan(.1);const values=[luminance(bg),luminance(fg)].sort((a,b)=>a-b);expect((values[1]+.05)/(values[0]+.05)).toBeGreaterThanOrEqual(4.5);}

test('challenge card and remaining chip switch palettes live while the action stays connected',async()=>{
 const press=jest.fn(),challenge=recommendHomeBadge(badgeProgress([]),0)!;
 await render(theme(false,<HomeBadgeChallenge challenge={challenge} onPress={press}/>));
 expect(screen.getByTestId('home-badge-challenge')).toHaveStyle({backgroundColor:'#F5F7F1'});
 await screen.rerender(theme(true,<HomeBadgeChallenge challenge={challenge} onPress={press}/>));
 readable(screen.getByTestId('home-badge-challenge'),screen.getByText(/다음엔 이 뱃지/));
 readable(screen.getByTestId('home-challenge-remaining'),screen.getByText(/남음$/));
 await fireEvent.press(screen.getByTestId('home-challenge-start'));expect(press).toHaveBeenCalledTimes(1);
 await screen.rerender(theme(false,<HomeBadgeChallenge challenge={challenge} onPress={press}/>));
 expect(screen.getByTestId('home-badge-challenge')).toHaveStyle({backgroundColor:'#F5F7F1'});
});

test('support hero adapts its background and foreground together without changing navigation',async()=>{
 await render(theme(false,<ServiceInfo/>));
 expect(screen.getByTestId('support-intro')).toHaveStyle({backgroundColor:'#FFF1E6'});
 await screen.rerender(theme(true,<ServiceInfo/>));
 readable(screen.getByTestId('support-intro'),screen.getByText(/달리는 길이,/));
 await fireEvent.press(screen.getByTestId('support-about'));expect(mockPush).toHaveBeenLastCalledWith('/service-about');
});

test('all guide steps and native map callouts follow dark mode and restore original light surfaces',async()=>{
 await render(theme(true,<ServiceGuide/>));
 for(let index=1;index<=4;index++)readable(screen.getByTestId(`guide-step-label-${index}`),screen.getByText(`STEP 0${index}`));
 readable(screen.getByTestId('guide-path-1'),screen.getByText('홈 → 코스 생성하러 가기'));
 readable(screen.getByTestId('guide-navigation-callout'),screen.getByText('다음 교차로에서 좌회전'));
 await screen.rerender(theme(false,<ServiceGuide/>));
 expect(screen.getByTestId('guide-step-label-1')).toHaveStyle({backgroundColor:'#FFE7D8'});
 expect(screen.getByTestId('guide-path-1')).toHaveStyle({backgroundColor:'#FFF0E5'});
});

test('only unearned badge compositing is clipped, preserving earned artwork bounds',async()=>{
 await render(theme(true,<BadgeImage id="heart" size={80} earned={false}/>));
 expect(screen.getByTestId('badge-image-heart')).toHaveStyle({borderRadius:40,overflow:'hidden'});
 await screen.rerender(theme(true,<BadgeImage id="heart" size={170} earned/>));
 expect(StyleSheet.flatten(screen.getByTestId('badge-image-heart').props.style).overflow).toBeUndefined();
});
