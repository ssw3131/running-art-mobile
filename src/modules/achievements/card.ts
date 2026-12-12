import { fromByteArray } from 'base64-js';
import { strToU8 } from 'fflate';
import { durationLabel, paceLabel, type Run, type RunPoint } from '../running/model.ts';

export type CardOptions = { format: 'story' | 'feed' | 'card' | 'square'; nickname: boolean; date: boolean };
export const defaultCardOptions: CardOptions = { format: 'story', nickname: true, date: true };
export const cardSize = (format: CardOptions['format']) => ({ width: 1080, height: format === 'story' ? 1920 : format === 'square' ? 1080 : format === 'feed' ? 1350 : 903 });

export type CardArtwork = {course?:{name:string;snapshot:{shape:string;route:[number,number][]}}|null;points?:Pick<RunPoint,'longitude'|'latitude'|'segment'>[];badgeId?:string};

type CardRun = Pick<Run, 'status' | 'startedAt' | 'activeMs' | 'distanceM' | 'courseOutcome' | 'reason'>;
export function cardContent(run: CardRun, name: string, options: CardOptions, artwork?: CardArtwork) {
  if (run.status !== 'completed') throw new Error('Only completed runs can be shared');
  const date = new Date(run.startedAt);
  const paths: [number,number][][] = run.courseOutcome==='finished'&&artwork?.course ? [artwork.course.snapshot.route] : [];
  if(!paths.length){let segment:number|undefined;for(const point of artwork?.points??[]){if(segment!==point.segment){paths.push([]);segment=point.segment;}paths[paths.length-1].push([point.longitude,point.latitude]);}}
  return {
    ...(artwork?{pathUri:cardPath(paths),badgeId:run.courseOutcome==='finished'?artwork.badgeId:undefined}:{}),
    title: artwork?.course ? `${[...artwork.course.name.normalize('NFC').replace(/[\p{Cc}\p{Cf}]/gu,'').trim()].slice(0,30).join('')} ${run.courseOutcome==='finished'?'완주':'러닝 기록'}` : (run.reason?.startsWith('[시뮬레이션]') ? '시뮬레이션 · ' : '') + (run.courseOutcome === 'finished' ? '코스 완주' : '러닝 기록'),
    nickname: options.nickname ? [...name.normalize('NFC').replace(/[\p{Cc}\p{Cf}]/gu, '').trim()].slice(0, 20).join('') || '러너' : null,
    date: options.date ? `${date.getFullYear()}.${String(date.getMonth()+1).padStart(2,'0')}.${String(date.getDate()).padStart(2,'0')}` : null,
    distance: `${(run.distanceM / 1000).toFixed(2)} km`,
    duration: durationLabel(run.activeMs),
    pace: paceLabel(run.activeMs, run.distanceM),
  };
}
export type CardContent = ReturnType<typeof cardContent>;
export function cardGradient(format: CardOptions['format']) {
  const height = cardSize(format).height / 3;
  const angle=(format==='story'?112.87366570023667:126.86989832886292)*Math.PI/180;
  const dx=Math.sin(angle),dy=-Math.cos(angle),length=360*Math.abs(dx)+height*Math.abs(dy);
  const x1=180-length*dx*5/14,y1=height/2-length*dy*5/14;
  const x2=180+length*dx*5/14,y2=height/2+length*dy*5/14;
  return `data:image/svg+xml;base64,${fromByteArray(strToU8(`<svg xmlns="http://www.w3.org/2000/svg" width="360" height="${height}"><defs><linearGradient id="g" gradientUnits="userSpaceOnUse" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"><stop stop-color="#FF9A2E"/><stop offset="1" stop-color="#FC3F80"/></linearGradient></defs><rect width="360" height="${height}" fill="url(#g)"/></svg>`))}`;
}

/** Local outline only: normalize coordinates without map tiles or address requests. */
export function cardPath(paths:readonly (readonly [number,number][])[]) {
 const valid=paths.map(path=>path.filter(p=>p.every(Number.isFinite))).filter(path=>path.length>1);
 const points=valid.flat();if(!points.length)return null;
 const ratio=Math.cos(points.reduce((s,p)=>s+p[1],0)/points.length*Math.PI/180);
 const [minX,maxX,minY,maxY]=points.reduce((b,p)=>[Math.min(b[0],p[0]*ratio),Math.max(b[1],p[0]*ratio),Math.min(b[2],-p[1]),Math.max(b[3],-p[1])],[Infinity,-Infinity,Infinity,-Infinity]);
 const scale=184/Math.max(maxX-minX,maxY-minY,0.00001);
 const width=Math.max(16,(maxX-minX)*scale+16),height=Math.max(16,(maxY-minY)*scale+16);
 const lines=valid.map(path=>{const stride=Math.max(1,Math.ceil(path.length/2000));return `<polyline points="${path.filter((_,i)=>i===0||i===path.length-1||i%stride===0).map(p=>`${((p[0]*ratio-(minX+maxX)/2)*scale+width/2).toFixed(2)},${((-p[1]-(minY+maxY)/2)*scale+height/2).toFixed(2)}`).join(' ')}" fill="none" stroke="white" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/>`;}).join('');
 return `data:image/svg+xml;base64,${fromByteArray(strToU8(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${lines}</svg>`))}`;
}
