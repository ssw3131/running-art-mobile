import React from 'react';
import {fireEvent,render,screen} from '@testing-library/react-native';
import RunPath from '../../src/features/running/RunPath';
import {ThemeProvider} from '../../src/theme/ThemeProvider';
import {colors,darkColors} from '../../src/theme/tokens';
let mockAllowed=true;
jest.mock('../../src/modules/map/use-map-transfer',()=>({useMapTransfer:()=>({allowed:mockAllowed})}));
jest.mock('../../src/features/course-generation/MapCredits',()=>({MapCredits:()=>null}));
jest.mock('@maplibre/maplibre-react-native',()=>{
 const React=require('react'),{View}=require('react-native');
 return {Map:View,Camera:React.forwardRef((_p:any,ref:any)=>{React.useImperativeHandle(ref,()=>({fitBounds:jest.fn()}));return null;}),GeoJSONSource:View,Layer:View};
});
const points:any=[{longitude:127,latitude:37,segment:0},{longitude:127.001,latitude:37.001,segment:0}];
beforeEach(()=>{mockAllowed=true;process.env.EXPO_PUBLIC_MAPTILER_API_KEY='test-key';});
afterEach(()=>{delete process.env.EXPO_PUBLIC_MAPTILER_API_KEY;});
test('completed record follows dark/light map style and recovers a failed style on theme change',async()=>{
 const view=await render(<ThemeProvider palette={darkColors}><RunPath points={points} background/></ThemeProvider>);
 expect(screen.getByTestId('record-path-map').props.mapStyle).toContain('/streets-v2-dark/');
 await fireEvent(screen.getByTestId('record-path-map'),'didFailLoadingMap');
 expect(screen.getByTestId('record-path-map').props.mapStyle.layers[0].paint['background-color']).toBe(darkColors.navigation);
 await view.rerender(<ThemeProvider palette={colors}><RunPath points={points} background/></ThemeProvider>);
 expect(screen.getByTestId('record-path-map').props.mapStyle).toContain('/streets-v2/');
});
test('without map transfer consent, dark fallback displays the path without requesting remote tiles',async()=>{
 mockAllowed=false;await render(<ThemeProvider palette={darkColors}><RunPath points={points} background/></ThemeProvider>);
 expect(screen.getByTestId('record-path-map').props.mapStyle.layers[0].paint['background-color']).toBe(darkColors.navigation);
});
