export const policyTitles = { terms: '이용약관', privacy: '개인정보처리방침', location: '위치정보 이용약관', 'delete-account': '회원탈퇴 신청 및 결과 조회' };
export type PolicyKind = keyof typeof policyTitles;

export function policyPublicationLabel(id: string, timestamp: string): string {
  const date = new Date(timestamp).toLocaleDateString('ko-KR');
  return id.startsWith('runpen-test-')
    ? `현재 가입 동의 대상 · 시험 게시 ${date}`
    : `정책 게시 ${date}`;
}
