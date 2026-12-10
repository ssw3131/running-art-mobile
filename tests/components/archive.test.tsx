jest.mock('../../src/features/service/HomePreview',()=>({HomePreview:()=>null}));
import React from 'react';
import { act,fireEvent,render,screen } from '@testing-library/react-native';
import CoursesScreen from '../../src/features/courses/CoursesScreen';
import { getStorage } from '../../src/modules/storage/database';
let mockOwner:string|null=null;
jest.mock('../../src/features/auth/use-auth',()=>({useAuth:()=>({ready:true,account:mockOwner?{id:mockOwner}:null})}));
jest.mock('../../src/modules/storage/database',()=>({getStorage:jest.fn()}));
jest.mock('../../src/features/usage/use-usage',()=>({useUsage:()=>({data:{version:1,generation:{used:2,total:5},save:{used:5,total:15}},error:'',refresh:jest.fn()})}));
const row=(i:number)=>({id:String(i),name:'코스 '+i,shape:'heart',lengthKm:5,createdAt:1,source:'osm'});
beforeEach(()=>{mockOwner=null;});
test('a previously empty archive shows newly saved courses on refresh',async()=>{
 const list=jest.fn().mockResolvedValueOnce([]).mockResolvedValueOnce([row(1),row(2)]);
 jest.mocked(getStorage).mockResolvedValue({courses:{recover:async()=>false,list,count:async()=>2},runs:{active:async()=>null}} as any);
 await render(<CoursesScreen embedded/>);
 expect(screen.getByTestId('courses-empty')).toBeVisible();
 await act(async()=>{await screen.getByTestId('saved-courses-scroll').props.refreshControl.props.onRefresh();});
 expect(screen.queryByTestId('courses-empty')).toBeNull();
 expect(screen.getByTestId('course-row-1')).toBeVisible();
 expect(screen.getByTestId('course-row-2')).toBeVisible();
});
test('UI-ARCHIVE-01: page size boundary loads on scroll and retains existing courses',async()=>{
 const list=jest.fn().mockResolvedValueOnce(Array.from({length:31},(_,i)=>row(i))).mockResolvedValueOnce([row(30)]);
 jest.mocked(getStorage).mockResolvedValue({courses:{recover:async()=>{},list,count:async()=>31},runs:{active:async()=>null}} as any);
 await render(<CoursesScreen embedded/>);expect(screen.getByTestId('course-row-29')).toBeVisible();expect(screen.queryByTestId('course-row-30')).toBeNull();
 expect(screen.queryByText('더 보기')).toBeNull();expect(screen.queryByTestId('courses-refresh')).toBeNull();
 await fireEvent.scroll(screen.getByTestId('saved-courses-scroll'),{nativeEvent:{contentOffset:{y:3000},layoutMeasurement:{height:800},contentSize:{height:3800}}});expect(screen.getByTestId('course-row-30')).toBeVisible();expect(screen.getByTestId('course-row-0')).toBeVisible();expect(list).toHaveBeenLastCalledWith(31,30);
});
test('UI-ARCHIVE-02: account transition suppresses old pending page and its error',async()=>{
 let finish!:(rows:any[])=>void;const list=jest.fn().mockImplementationOnce(()=>new Promise(r=>{finish=r;})).mockResolvedValueOnce([row(99)]);
 jest.mocked(getStorage).mockResolvedValue({courses:{recover:async()=>{},list,count:async()=>1},runs:{active:async()=>null}} as any);
 await render(<CoursesScreen embedded/>);mockOwner='new-account';await screen.rerender(<CoursesScreen embedded/>);expect(screen.getByTestId('course-row-99')).toBeVisible();
 await act(async()=>finish([row(1)]));expect(screen.queryByTestId('course-row-1')).toBeNull();expect(screen.getByTestId('course-row-99')).toBeVisible();
});

test('only the selected saved row is highlighted; unfinished status does not select every row',async()=>{
 const rows=[{...row(1),unfinished:true,inProgress:false},{...row(2),unfinished:true,inProgress:true}];
 jest.mocked(getStorage).mockResolvedValue({courses:{recover:async()=>{},list:async()=>rows,count:async()=>2},runs:{active:async()=>({courseId:'2'})}} as any);
 await render(<CoursesScreen embedded/>);
 expect(screen.getByTestId('course-status-1')).toHaveTextContent('미완주');
 expect(screen.getByTestId('course-status-2')).toHaveTextContent('진행 중');
 expect(screen.getByTestId('course-row-1').props.accessibilityState.selected).toBe(false);
 expect(screen.getByTestId('course-row-2').props.accessibilityState.selected).toBe(true);
 await fireEvent.press(screen.getByTestId('course-row-1'));
 expect(screen.getByTestId('course-row-1').props.accessibilityState.selected).toBe(true);
 expect(screen.getByTestId('course-row-2').props.accessibilityState.selected).toBe(false);
});
