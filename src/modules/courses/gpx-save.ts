import { candidateForExport, CourseExportError } from './export.ts';
import { courseGpx } from './gpx.ts';
import type { CourseSnapshot } from './model.ts';

type Destination = { write(fileName: string, xml: string): Promise<void> };
export function createGpxSaver(choose: () => Promise<Destination | null>) {
  let active=false;
  return async(snapshot:CourseSnapshot,name:string,authorize:()=>Promise<void>,signal?:AbortSignal):Promise<'saved'|'cancelled'>=>{
    if(signal?.aborted)return 'cancelled';
    if(active)throw new CourseExportError('이미 GPX 저장이 진행 중이에요.');
    active=true;
    try {
      const document=courseGpx(candidateForExport(snapshot,name));
      const destination=await choose();
      if(!destination||signal?.aborted)return 'cancelled';
      // Archive save is the single durable entitlement for this course. Its
      // existing server operation handles duplicate saves and recovery.
      await authorize();
      if(signal?.aborted)return 'cancelled';
      try {await destination.write(document.fileName,document.xml);}
      catch {throw new CourseExportError('코스는 보관함에 저장됐어요. GPX 파일을 저장하지 못했어요. 다시 저장해도 횟수는 추가 차감되지 않아요.');}
      return 'saved';
    } finally {active=false;}
  };
}
