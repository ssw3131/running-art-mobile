import { Image } from 'expo-image';
import { Pressable, View, useWindowDimensions } from 'react-native';
import { AppText } from '@/components/ui/AppText';
import { formatPackPrice, type Pack } from '@/modules/packs/catalog';
import { useThemeColors } from '@/theme/ThemeProvider';

export function PackBenefits({generation,save,free=false}:{generation:number;save:number;free?:boolean}) {
  const c=useThemeColors(),{width,fontScale}=useWindowDimensions();
  const stacked=width<320||fontScale>1.3;
  return <View style={{flexDirection:stacked?'column':'row',gap:8,alignSelf:'center',width:'100%',maxWidth:292}}>
    {([{kind:'generation',label:'코스 생성',amount:generation},{kind:'save',label:free?'보관':'코스 저장',amount:save}] as const).map(item=><View key={item.kind} style={{flex:stacked?undefined:1,flexDirection:'row',gap:6,alignItems:'center',justifyContent:'center',paddingHorizontal:4,paddingVertical:5,borderRadius:5,backgroundColor:free?c.surface:c.background==='#FFFFFF'?'#FFD0B94D':c.navigation}}>
      <View style={{width:16,height:16,flexShrink:0}}><Image source={item.kind==='generation'?require('../../../assets/packs/figma-20261201/generation.svg'):require('../../../assets/packs/figma-20261201/archive.svg')} style={item.kind==='generation'?{position:'absolute',left:-1,top:-1,width:24,height:24}:{width:16,height:16}} accessible={false}/></View>
      <AppText weight="bold" style={{fontSize:12,lineHeight:18,color:free?c.subtle:c.background==='#FFFFFF'?'#AB7C64':c.subtle,flexShrink:1}}>{item.label}{free&&item.kind==='generation'&&<AppText style={{fontSize:10}}>(최초)</AppText>} <AppText weight={free?'bold':'black'} style={{fontSize:14,color:free?c.text:c.selected}}>{item.amount}회</AppText></AppText>
    </View>)}
  </View>;
}
export function PackCard({pack,selected=false,onSelect}:{pack:Pack;selected?:boolean;onSelect?:()=>void}) {
  const c=useThemeColors();
  const content=<View style={{minHeight:115,padding:selected?8:10,borderRadius:10,borderWidth:selected?3:1,borderColor:selected?c.selected:c.outline,backgroundColor:selected?(c.background==='#FFFFFF'?'#FFF5F0':c.navigation):c.surface,gap:12,justifyContent:'center'}}>
    <View style={{flexDirection:'row',alignItems:'flex-start',gap:10}}>
      {!!onSelect&&<Image source={selected?require('../../../assets/packs/figma-20261201/radio-on.svg'):require('../../../assets/packs/figma-20261201/radio-off.svg')} style={{width:24,height:24,flexShrink:0,marginTop:2}} accessible={false}/>}
      <View style={{flex:1,gap:4}}>
        <View style={{flexDirection:'row',alignItems:'center',flexWrap:'wrap',columnGap:8,rowGap:3}}>
          <AppText weight="bold" style={{fontSize:20,lineHeight:29}}>{pack.name}</AppText>
          {pack.recommended&&!!onSelect&&<View style={{borderRadius:20,backgroundColor:c.selected,paddingHorizontal:8,minHeight:16,justifyContent:'center'}}><AppText weight="bold" style={{fontSize:10,lineHeight:16,color:c.onAction}}>추천</AppText></View>}
          <AppText weight="bold" style={{marginLeft:'auto',fontSize:20,lineHeight:29,color:selected?c.selected:c.text}}>{formatPackPrice(pack.priceKrw)}</AppText>
        </View>
        <AppText style={{fontSize:12,lineHeight:18,color:c.subtle}}>{pack.description}</AppText>
      </View>
    </View>
    <PackBenefits generation={pack.generation} save={pack.save}/>
  </View>;
  return onSelect?<Pressable testID={`pack-${pack.id}`} accessibilityRole="radio" accessibilityLabel={`${pack.name}, 런칭 특별가 ${formatPackPrice(pack.priceKrw)}, 부가세 포함, 코스 생성 ${pack.generation}회, 코스 저장 ${pack.save}회`} accessibilityState={{selected,checked:selected}} aria-checked={selected} onPress={onSelect}>{content}</Pressable>:content;
}
