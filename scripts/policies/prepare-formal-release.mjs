import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const directory = new URL('../../docs/product/policies-release-20270101/', import.meta.url);
const previous = 'runpen-test-20261024-v2';
export const version = 'runpen-release-20270101-v1';
const dateToken = '공고일 {{noticeDate}} · 시행일 {{effectiveDate}}';
const dateFormat = new Intl.DateTimeFormat('ko-KR', {
  year: 'numeric', month: 'numeric', day: 'numeric', timeZone: 'Asia/Seoul',
});
function timestamp(input) {
  if (typeof input !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(input)
      || !Number.isFinite(Date.parse(input))) throw Error('Expected a timestamp with an explicit time zone');
  const [year, month, day] = input.slice(0, 10).split('-').map(Number);
  const calendar = new Date(Date.UTC(year, month - 1, day));
  if (calendar.getUTCMonth() !== month - 1 || calendar.getUTCDate() !== day) throw Error('Invalid calendar date');
  return Date.parse(input);
}
function koreanDate(time) {
  const parts = Object.fromEntries(dateFormat.formatToParts(time).map(({ type, value }) => [type, value]));
  return parts.year + '년 ' + parts.month + '월 ' + parts.day + '일';
}
const quote = value => "'" + value.replaceAll("'", "''") + "'";

export async function prepareFormalRelease(evidence) {
  const { change, noticeAt, noticeReference, individualNoticeAt, individualReference } = evidence;
  const effectiveAt = '2027-01-01T00:00:00+09:00';
  const effective = timestamp(effectiveAt);
  if (!['ordinary', 'adverse'].includes(change)) throw Error('Specify the assessed change type');
  const minimum = (change === 'adverse' ? 30 : 7) * 86400000;
  function checkNotice(when, reference) {
    if (typeof reference !== 'string' || !reference.trim()) throw Error('Missing notice evidence reference');
    if (effective - timestamp(when) < minimum) throw Error('Insufficient advance notice');
  }
  checkNotice(noticeAt, noticeReference);
  if (change === 'adverse') checkNotice(individualNoticeAt, individualReference);
  const dates = '공고일 ' + koreanDate(timestamp(noticeAt)) + ' · 시행일 ' + koreanDate(effective);
  const documents = await Promise.all(['terms', 'signup-privacy', 'privacy', 'location'].map(async name => {
    const source = (await readFile(new URL(name + '.txt', directory), 'utf8')).replaceAll('\r\n', '\n').trim();
    if (!source || source.length > 99000 || source.includes('\0')) throw Error('Invalid document: ' + name);
    if (name !== 'signup-privacy' && source.split(dateToken).length !== 2) throw Error('Missing publication date: ' + name);
    return quote(source.replace(dateToken, dates));
  }));
  const [terms, collection, privacy, location] = documents;
  return `BEGIN;
SET LOCAL standard_conforming_strings = on;
LOCK TABLE public.membership_policies, public.service_policies IN SHARE ROW EXCLUSIVE MODE;
DO $release$
BEGIN
 IF now() < '${effectiveAt}'::timestamptz THEN RAISE EXCEPTION 'Not yet effective'; END IF;
 IF public.get_membership_policy()->>'id' IS DISTINCT FROM '${previous}' THEN
   RAISE EXCEPTION 'Previous active policy mismatch; inspect existing publication';
 END IF;
 IF EXISTS (SELECT FROM public.service_policies WHERE published AND effective_at >= '${effectiveAt}'::timestamptz)
 THEN RAISE EXCEPTION 'Conflicting service publication'; END IF;
END;
$release$;
UPDATE public.membership_policies SET active=false WHERE id='${previous}' AND active;
INSERT INTO public.membership_policies(id,terms_body,privacy_body,published_at,active)
VALUES ('${version}',${terms},${collection},'${effectiveAt}',true);
INSERT INTO public.service_policies(id,kind,body,effective_at,published) VALUES
('${version}-privacy','privacy',${privacy},'${effectiveAt}',true),
('${version}-location','location',${location},'${effectiveAt}',true);
COMMIT;
`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [source, output] = process.argv.slice(2);
  if (!source || !output || process.argv.length !== 4) throw Error('Usage: node prepare-formal-release.mjs <reviewed-evidence.json> <new-file.sql>');
  const sql = await prepareFormalRelease(JSON.parse(await readFile(source, 'utf8')));
  await writeFile(output, sql, { flag: 'wx' });
}
