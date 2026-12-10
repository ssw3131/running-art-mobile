import test from 'node:test';
import assert from 'node:assert/strict';
import { darkColors as c } from '../src/theme/tokens.ts';
const luminance=hex=>{const v=hex.slice(1).match(/../g).map(h=>parseInt(h,16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);return v[0]*.2126+v[1]*.7152+v[2]*.0722;};
for(const [ink,paper] of [['selected','selectedSurface'],['allowanceHeading','allowanceSurface'],['allowanceText','allowanceInset'],['selected','allowanceInset'],['text','promotionSurface'],['muted','promotionSurface'],['stepText','stepSurface'],['pathText','pathSurface'],['challengeText','challengeSurface'],['challengeLabel','challengeSurface'],['challengeMuted','challengeSurface'],['challengeOnAction','challengeAction'],['rewardText','rewardSurface']]){
 test(`dark ${ink} text stays readable on ${paper}`,()=>{const values=[luminance(c[ink]),luminance(c[paper])].sort((a,b)=>a-b);assert.ok((values[1]+.05)/(values[0]+.05)>=4.5);});
}
