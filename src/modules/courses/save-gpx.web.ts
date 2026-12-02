import { CourseExportError } from './export';
import type { CourseSnapshot } from './model';
export async function saveCourseSnapshotGpx(_snapshot:CourseSnapshot,_name:string,_authorize:()=>Promise<void>,_signal?:AbortSignal):Promise<'saved'|'cancelled'> {
  throw new CourseExportError('GPX 파일 저장은 Android 앱에서 사용해 주세요.');
}
