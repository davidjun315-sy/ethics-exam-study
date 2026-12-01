-- 034: 기출 기반 연습문제 중 '근거 구절 찾기'(payload.type = 'evidence') 문제를 모두 출제 중지
-- 지우지 않습니다: 상태만 stale(출제 중지)로 바꿉니다. 풀이 기록 · 경험치 · 복습 기록은 그대로입니다. 여러 번 실행해도 안전합니다.
-- 코드도 이제 이 유형을 만들지 않으므로, 문제은행을 다시 동기화해도 되살아나지 않습니다.

update public.quiz_items
set status = 'stale', updated_at = now()
where kind = 'practice'
  and payload->>'type' = 'evidence'
  and status <> 'stale';

-- 확인 (모두 stale 이어야 함):
--   select status, count(*) from quiz_items where kind = 'practice' and payload->>'type' = 'evidence' group by status;
-- 되돌리기 (다시 내기):
--   update quiz_items set status = 'approved', updated_at = now() where kind = 'practice' and payload->>'type' = 'evidence' and status = 'stale';
