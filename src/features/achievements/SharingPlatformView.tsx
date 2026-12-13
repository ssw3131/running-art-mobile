import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Stack } from 'expo-router';
import { AppText, Button } from '@/components/ui';
import { AchievementImage as Image } from './AchievementImage';
import type { CardContent, CardOptions } from '@/modules/achievements/card';
import { openServiceTab } from '@/features/service/open-service-tab';

import { colors } from '@/theme/tokens';
import { useThemeColors } from '@/theme/ThemeProvider';
type Platform='kakao'|'instagram'|'story'|'save';
const tabs=[['kakao','카카오톡',require('../../../assets/achievements/sharing-20261109/kakao.svg')],['instagram','인스타그램',require('../../../assets/achievements/sharing-20261109/instagram.png')],['story','인스타스토리',require('../../../assets/achievements/sharing-20261109/story.png')],['save','이미지 저장',require('../../../assets/achievements/sharing-20261109/image.svg')]] as const;
export function SharingPlatformView({platform,choose,format,setFormat,busy,content,options,toggle,error,retry,uri,imageReady,imageLocked,assetError,message,reload,onAction,canvas}:{platform:Platform;choose(value:Platform):void;format:'square'|'story';setFormat(value:'square'|'story'):void;busy:boolean;content:CardContent|null;options:Pick<CardOptions,'nickname'|'date'>;toggle(field:'nickname'|'date'):void;error:string;retry():void;uri:string|null;imageReady:boolean;imageLocked:boolean;assetError:boolean;message:string;reload():void;onAction():void;canvas:ReactNode}){
 const insets=useSafeAreaInsets(),c=useThemeColors(),{width}=useWindowDimensions(),portrait=format==='story';
 const isDark=c.background!==colors.background;
 const selectedBackground=isDark?c.selectedSurface:'#FFF1E9';
 const selectedText=isDark?c.selected:'#D94700';
 const selectorBackground=c.background===colors.background?'#F7F7F8':c.navigation;
 const previewBackground=c.background===colors.background?'#F6F6F8':c.navigation;
 const previewWidth=portrait?Math.min(234,width-88):Math.min(316,width-96),previewHeight=previewWidth*(portrait?16/9:1);
 return <ScrollView testID="run-card-content" style={{backgroundColor:c.background}} contentContainerStyle={{paddingHorizontal:24,paddingTop:31,paddingBottom:Math.max(44,insets.bottom+16),gap:31,width:'100%',maxWidth:412,alignSelf:'center'}}>
  <Stack.Screen options={{title:'공유하기'}}/>
  {!content&&!error&&<ActivityIndicator accessibilityLabel="카드 기록 확인 중"/>}
  {!!error&&<><AppText accessibilityRole="alert">{error}</AppText><Button label="다시 불러오기" onPress={retry}/></>}
  {content&&<>
   <View style={{alignItems:'center',gap:6}}><AppText family="roboto" weight="semibold" style={{fontSize:24,lineHeight:32,textAlign:'center'}}>어디에 공유할까요?</AppText><AppText style={{fontSize:12,lineHeight:18,color:c.subtle,textAlign:'center'}}>공유할 곳을 선택하면 알맞은 형식으로 준비해요.</AppText></View>
   <View accessibilityRole="tablist" style={{flexDirection:'row',gap:8}}>{tabs.map(([value,label,asset])=><Pressable key={value} testID={`share-platform-${value}`} accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{selected:platform===value,disabled:busy}} disabled={busy} onPress={()=>choose(value)} style={{flex:1,minHeight:83,borderRadius:14,borderWidth:1.5,borderColor:platform===value?c.selected:'transparent',backgroundColor:platform===value?selectedBackground:selectorBackground,alignItems:'center',paddingTop:11,gap:15}}><View testID={`share-platform-icon-${value}`} style={{width:value==='save'?26:24,height:value==='save'?26:24,...(value==='instagram'||value==='story'?{borderRadius:12,overflow:'hidden' as const}:{})}}><Image testID={`share-platform-art-${value}`} source={platform===value&&value==='save'?require('../../../assets/achievements/sharing-20261109/image-selected.svg'):asset} tintColor={value==='save'?(platform===value?selectedText:c.text):undefined} style={value==='kakao'?{width:40,height:40,position:'absolute',left:-8,top:-8,transform:[{scale:0.6}]}:{width:value==='save'?26:24,height:value==='save'?26:24}} contentFit="contain"/></View><AppText weight={platform===value?'bold':'regular'} style={{fontSize:11,lineHeight:16,color:platform===value?selectedText:c.muted}}>{label}</AppText></Pressable>)}</View>
   <View style={{gap:3}}><AppText weight="bold" style={{fontSize:18,lineHeight:26}}>이미지로 기록을 공유해요</AppText><AppText style={{fontSize:12,lineHeight:20,color:c.muted}}>{platform==='save'?'원하는 비율을 골라 기기에 저장하세요.':platform==='kakao'?'카카오톡에 맞는 정사각형 이미지로 준비했어요.':platform==='story'?'스토리에 맞는 세로형 이미지로 준비했어요.':'인스타그램에 맞는 정사각형 이미지로 준비했어요.'}</AppText></View>
   {platform==='save'&&<View style={{gap:8}}><AppText weight="bold" style={{fontSize:14,color:c.muted}}>이미지 비율</AppText><View style={{flexDirection:'row',gap:8}}>{(['square','story'] as const).map(value=><Pressable key={value} testID={`card-format-${value}`} accessibilityRole="radio" accessibilityLabel={value==='square'?'정사각형 1:1':'세로형 9:16'} accessibilityState={{checked:format===value,disabled:busy}} disabled={busy} onPress={()=>setFormat(value)} style={{flex:1,minHeight:42,borderWidth:1,borderColor:format===value?c.selected:'transparent',borderRadius:14,backgroundColor:format===value?selectedBackground:selectorBackground,alignItems:'center',justifyContent:'center'}}><AppText weight="bold" style={{fontSize:14,color:format===value?selectedText:c.muted}}>{value==='square'?'정사각형 1:1':'세로형 9:16'}</AppText></Pressable>)}</View></View>}
    <View style={{gap:15}}>
      <View style={{flexDirection:'row',justifyContent:'center',gap:24,flexWrap:'wrap'}}>
        {(['nickname','date'] as const).map(field=><Pressable key={field} testID={`card-option-${field}`} hitSlop={10} accessibilityRole="checkbox" accessibilityLabel={field==='nickname'?'닉네임 표시':'날짜 표시'} accessibilityState={{checked:options[field],disabled:busy}} disabled={busy} onPress={()=>toggle(field)} style={{minHeight:24,flexDirection:'row',alignItems:'center',gap:8}}>
          {options[field]?<Image testID={`card-option-${field}-art`} source={isDark?require('../../../assets/achievements/sharing-20261213/checkbox-on-dark.svg'):require('../../../assets/ui/checkbox-on.svg')} style={{width:24,height:24}} contentFit="contain"/>:<View style={{width:24,height:24,borderRadius:5,borderWidth:1.5,borderColor:c.muted,backgroundColor:c.surface}}/>}<AppText weight="bold" style={{fontSize:14,color:c.text}}>{field==='nickname'?'닉네임 표시':'날짜 표시'}</AppText>
        </Pressable>)}
      </View>
    <View style={{backgroundColor:previewBackground,borderRadius:16,paddingVertical:portrait?20:24,paddingHorizontal:portrait?20:24,minHeight:previewHeight+(portrait?48:66),alignItems:'center'}}>
     {uri?<Image testID="card-png-preview" source={{uri}} style={{width:previewWidth,height:previewHeight,borderRadius:14}} contentFit="contain" onError={reload}/>:<View style={{width:previewWidth,height:previewHeight,borderRadius:14,overflow:'hidden'}}><View style={{width:360,height:portrait?640:360,transformOrigin:'top left',transform:[{scale:previewWidth/360}]}}>{canvas}</View></View>}
    </View>
    </View>
    <View style={{gap:5,marginTop:-16}}><AppText style={{fontSize:11,lineHeight:20,color:c.subtle}}>{portrait?`${platform==='save'?'직사각형':'스토리'} · 9:16 · 1080 × 1920 px`:'정사각형 · 1:1 · 1080 × 1080 px'}</AppText>{platform!=='save'&&<AppText style={{fontSize:12,lineHeight:20,color:c.muted}}>{platform==='kakao'?'카카오톡에서 이미지를 확인하고 공유해 주세요.':platform==='story'?'스토리에서 이미지에 문구나 스티커를 더해 보세요.':'인스타그램에서 이미지를 확인하고 게시해 주세요.'}</AppText>}</View>
    {!imageReady&&!assetError&&<View testID="card-loading" style={{flexDirection:'row',gap:8,alignItems:'center'}}><ActivityIndicator color={c.action}/><AppText variant="caption">공유할 이미지를 불러오고 있어요.</AppText></View>}
    {assetError&&<Button label="카드 이미지 다시 불러오기" variant="outline" onPress={reload}/>}
    {!!message&&<AppText testID="card-message" accessibilityRole="alert" variant="caption">{message}</AppText>}
    <View style={{marginTop:20}}><Button testID={platform==='save'?'card-save':platform==='story'?'card-story':'card-share'} label={platform==='save'?'이미지 저장하기':platform==='kakao'?'카카오톡으로 공유 하기':platform==='story'?'인스타 스토리로 공유 하기':'인스타그램으로 공유 하기'} disabled={imageLocked} loading={busy} labelStyle={{fontSize:20}} onPress={onAction}/></View>
   <Button label="홈으로" variant="outline" labelStyle={{fontSize:16,color:c.subtle}} contentStyle={{minHeight:50}} onPress={()=>openServiceTab('/')}/>
  </>}
 </ScrollView>;
}