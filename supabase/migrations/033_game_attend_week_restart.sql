-- 033: 출석이 끊겨도 1일차가 아니라 그 주(보상 주간)의 첫날부터 다시
-- 교체만 합니다: game_attend 함수 하나 (029 판을 바꿈). 표 · 출석 기록 · 받은 보상 · 뽑기권은 그대로입니다. 여러 번 실행해도 안전합니다.
-- 029 다음에 실행하세요. 이 SQL 을 실행하기 전에는 예전처럼 끊기면 1일차부터입니다.
--
-- 규칙 (28일 = 7일씩 4주, 7 · 14 · 21 · 28일차가 보상 날)
--   - 어제 출석했으면 +1 (28일차 다음은 1일차)
--   - 하루라도 빠지면 지금 주의 첫날부터: 1~6일차 → 1 · 8~13일차 → 8 · 15~20일차 → 15 · 22~27일차 → 22
--   - 그 주를 다 채운 날(7 · 14 · 21일차) 다음에 빠지면 다음 주 첫날부터 (8 · 15 · 22), 28일차를 채웠으면 새 바퀴 1일차
--   - 코인 · 보상 · 이미 받은 보상 건너뛰기 · 28일차에 한 판 끝은 029 와 같음

create or replace function public.game_attend(p_learner text, p_day date)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  st game_attendance;
  v_log game_attendance_log;
  v_day int;
  v_coins int;
  v_ticket text;
  v_granted int;
  v_claimed int[];
begin
  perform game_lock_wallet(p_learner);
  insert into game_attendance (learner) values (p_learner) on conflict (learner) do nothing;
  select * into st from game_attendance where learner = p_learner for update;

  select * into v_log from game_attendance_log where learner = p_learner and day = p_day;
  if found then
    return jsonb_build_object('already', true, 'day', v_log.cycle_day, 'coins', v_log.coins, 'ticket', v_log.ticket,
      'bestDay', st.best_day, 'claimed', to_jsonb(st.claimed));
  end if;

  if st.last_day = p_day - 1 and st.cycle_day between 1 and 27 then
    v_day := st.cycle_day + 1;
  elsif st.cycle_day between 1 and 27 then
    -- 033: 끊김 → 그 주 첫날 (주를 다 채웠으면 다음 주 첫날)
    v_day := case when st.cycle_day % 7 = 0 then st.cycle_day + 1 else ((st.cycle_day - 1) / 7) * 7 + 1 end;
  else
    v_day := 1;
  end if;
  v_coins := ((v_day - 1) % 7 + 1) * 10;
  v_claimed := coalesce(st.claimed, '{}');
  v_ticket := null;
  if v_day in (7, 14, 21, 28) and not (v_day = any(v_claimed)) then
    v_ticket := case v_day when 7 then 'normal10' when 14 then 'rare_pick' when 21 then 'rare10' else 'epic_pick' end;
    v_claimed := array_append(v_claimed, v_day);
  end if;
  -- 28일차 보상을 받으면 한 판 끝 → 다음 판은 네 보상을 다시
  if v_day = 28 then
    v_claimed := '{}';
  end if;

  insert into game_attendance_log (learner, day, cycle_day, coins, ticket) values (p_learner, p_day, v_day, v_coins, v_ticket);
  v_granted := game_grant(p_learner, v_coins, 'attend', 'attend:' || p_day::text, p_day, jsonb_build_object('day', v_day, 'ticket', v_ticket), null);
  if v_ticket is not null then
    insert into game_tickets (learner, kind, count) values (p_learner, v_ticket, 1)
      on conflict (learner, kind) do update set count = game_tickets.count + 1, updated_at = now();
  end if;
  update game_attendance set last_day = p_day, cycle_day = v_day, best_day = greatest(best_day, v_day),
    claimed = v_claimed, rare_pending = false, updated_at = now()
    where learner = p_learner returning * into st;
  return jsonb_build_object('already', false, 'day', v_day, 'coins', v_granted, 'ticket', v_ticket,
    'bestDay', st.best_day, 'claimed', to_jsonb(st.claimed));
end $$;

revoke all on function public.game_attend(text, date) from public, anon, authenticated;
grant execute on function public.game_attend(text, date) to service_role;

notify pgrst, 'reload schema';

-- 확인:
--   select learner, last_day, cycle_day, claimed from game_attendance order by updated_at desc limit 5;
-- 되돌리기: 029 의 game_attend 를 다시 실행하면 예전 규칙(끊기면 1일차)으로 돌아갑니다.
