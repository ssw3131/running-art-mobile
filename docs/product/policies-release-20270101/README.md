# 2027년 1월 1일 정식 가입 버전 준비

예정 버전은 `runpen-release-20270101-v1`이다. 2026년 12월 6일에 확인한 운영 버전은 `runpen-test-20261024-v2`이고 공개 공지 목록은 0건이었다. 12월 5일 검토본 게시와 2027년 1월 1일로 표시한 공고일만으로는 최종 변경 공지 시각을 확정할 수 없다.

## 문안

이용약관, 전체 개인정보처리방침, 위치정보 이용약관은 12월 5일 게시 HTML의 본문 순서대로 동결했다. 탐색용 목차·공통 배너·하단 메뉴는 제외하고 표는 행 단위로 옮겼다. 공고일·시행일은 실제 발행 시 채운다. 가입 전용 수집·이용 안내는 공개 개인정보처리방침 제2~4절과 이용약관 제3~4조의 필수 가입 범위를 발췌·정리했다. 방침 전체의 열람과 위치·지도 선택은 별개다. [이용약관](https://policies.alohalab.co.kr/terms) · [개인정보처리방침](https://policies.alohalab.co.kr/privacy) · [위치정보 이용약관](https://policies.alohalab.co.kr/location)

| 게시 HTML | SHA-256 |
|---|---|
| terms | cd417cf3dd15f8d8b62600e2cbc71c3577a6f96b8d2db26518ff8c08084d5158 |
| privacy | df16a0b7b6fba356b60136724f4c75d09dd3a503cb213a504a498bfb2e90aad1 |
| location | e67a9a010ce268f018b2695c493679a9227ac57ff573e0648c32b22660a4311a |

## 전환 조건과 절차

1. 변경 내용·시행일·해당 문안 버전을 명시한 실제 공지의 주소나 보관번호와 최초 게시시각을 확인한다. 1월 1일 0시 한국시간 시행 시 일반 변경은 12월 25일 0시까지, 불리한 변경은 12월 2일 0시까지 공지하고 개별 안내도 확인한다. 이보다 늦으면 공고일을 소급해 쓰지 말고 시행 예정일과 문서 버전을 다시 정한다.
2. 증빙 JSON에 `change` (ordinary 또는 adverse), `noticeAt` (시간대 포함), `noticeReference` (보관번호 또는 주소)를 기록한다. adverse에는 `individualNoticeAt`과 `individualReference`도 필요하다. 해당 레퍼런스의 내용과 대상은 운영자가 원본으로 확인한다.
3. `node scripts/policies/prepare-formal-release.mjs evidence.json release.sql`로 SQL을 생성한다. 공개 웹의 검토본 표시를 제거하고 실제 공고·시행일과 본문이 승인된 문안 및 SQL과 일치하는지 확인한다. 이 명령은 DB나 웹에 접속하지 않는다.
4. 시행 시각에 승인한 SQL을 한 트랜잭션으로 실행한다. 시각 미도달, 예상과 다른 기존 활성 버전 또는 정책 충돌이 나타나면 트랜잭션을 롤백한다. 네트워크 단절 후에는 재실행 전에 `get_membership_policy()` 및 세 종류의 `get_service_policy(kind)`로 커밋 여부·버전·본문을 먼저 확인한다. 서버 RPC의 기존 열람·제출 계약을 사용한다. 자동 예약 작업은 등록하지 않았다.
5. 전환 후 기존 약관 원문과 수락 시각을 유지하고, 신규 가입·재동의에서 화면에 표시한 ID가 제출되는지 확인한다. 시행 직전·직후 및 응답 유실은 [격리 DB 시험](../../../tests/formal-policy-release.test.mjs)에서 재현한다.
