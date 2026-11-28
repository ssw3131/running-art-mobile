import { useMemo } from 'react';
import { useAuth } from '@/features/auth/use-auth';
import RunSharePanel from '@/features/running/RunSharePanel';
import { homePathSvg, type HomePath } from '@/modules/home/model';
import { useRunResult, type RunResult } from './use-run-result';
import { useShareMap } from './use-share-map';

function routeOutline(data: RunResult) {
  const paths: HomePath[] = [];
  if (data.course) paths.push(data.course.snapshot.route);
  else {
    let previousSegment: number | undefined;
    for (const point of data.points) {
      if (point.segment !== previousSegment) { paths.push([]); previousSegment = point.segment; }
      paths[paths.length - 1].push([point.longitude, point.latitude]);
    }
  }
  const stride = Math.max(1, Math.ceil(paths.reduce((sum, path) => sum + path.length, 0) / 2000));
  return homePathSvg(paths.map(path => path.filter((_, i) => i === 0 || i === path.length - 1 || i % stride === 0)), '#FC5602');
}

export function RouteLinkPanel({ id, disabled, onBusy }: { id: string; disabled: boolean; onBusy(value: boolean): void }) {
  const { data } = useRunResult(id);
  const { account } = useAuth();
  const map = useShareMap(data, account?.id ?? '', true, false);
  const pathUri = useMemo(() => data ? routeOutline(data) : undefined, [data]);
  return <RunSharePanel card="platform" id={id} disabled={disabled} onBusy={onBusy} previewContent={{ mapUri: map.uri, pathUri }}/>;
}
