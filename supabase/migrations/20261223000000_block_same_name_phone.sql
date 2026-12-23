-- 前台報名：姓名和電話都和一筆有效報名相同時直接擋下（丟出 already_registered），不再只在後台標成疑似重複。

/*
 * submit_registration 只多了「已經報名過」的檢查，其他和 20261129000000_registrant_chooses_role.sql 的版本相同。
 * - 姓名用 name_key 比（去掉所有空白、英文不分大小寫，和疑似重複同一套），「王 小美」和「王小美」視為相同。
 * - 電話由報名服務整理成存檔的格式再傳進來，直接比。沒有電話的人（發報名編號）不比。
 * - 只比目前年度、還沒取消的報名；取消後可以用同樣的姓名和電話重新報名。
 * - 同一組姓名與電話同時送出很多次時一次只處理一個（交易鎖），不會兩筆都通過檢查。
 * - 其他欄位都通過檢查、寫入之後才比對（見下方），不能拿來不留痕跡地試探。
 * - 送出編號用過時照舊回傳上次存下的報名（回應斷掉後重按），不算重複。
 * 後台（staff_submit_registration）不擋，總管理員仍可以代為新增。
 * 只開放給網站伺服器呼叫（見檔案最後）。
 */
create or replace function public.submit_registration(
  p_venue_id uuid,
  p_stake_id uuid,
  p_ward_id uuid,
  p_name text,
  p_phone text,
  p_email text,
  p_line_id text,
  p_portrait_consent boolean,
  p_locale text,
  p_course_ids uuid[] default '{}',
  p_lunch_option_id uuid default null,
  p_choir_part text default null,
  p_services text[] default '{}',
  p_printed_handbook boolean default false,
  p_submission_key uuid default null,
  p_role text default null
)
returns public.registrations
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conference public.conferences;
  v_role text := coalesce(p_role, 'attendee');
  v_saved_id uuid;
  v_registration public.registrations;
  v_name_key text := public.registration_name_key(public.trim_blank(p_name));
begin
  select * into v_conference from public.conferences where is_current for key share;

  v_saved_id := public.claim_submission(
    p_submission_key,
    'submit',
    public.new_registration_fingerprint(
      p_venue_id, p_stake_id, p_ward_id, p_name, p_phone, p_email, p_line_id, p_portrait_consent,
      p_course_ids, p_lunch_option_id, p_choir_part, p_services, p_printed_handbook, v_role
    ),
    null
  );
  if v_saved_id is not null then
    select r.* into v_registration
    from public.registrations r
    join public.submissions s on s.registration_id = r.id
    where s.key = p_submission_key and r.status = 'registered' and r.updated_at <= s.created_at;
    if v_registration.id is null then
      raise exception 'submission_key_reused';
    end if;
    return v_registration;
  end if;

  if v_conference.id is null
    -- 時間點沒填時比較結果是 null，也當成不在報名期間。
    or not coalesce(
      now() >= v_conference.registration_opens_at and now() < v_conference.registration_closes_at,
      false
    )
  then
    raise exception 'registration_not_open';
  end if;

  -- 同一組姓名與電話一次只處理一個，鎖到交易結束，不會兩筆都通過下面的檢查。
  if p_phone is not null and v_name_key <> '' then
    perform pg_advisory_xact_lock(
      hashtextextended('submit_registration:' || v_conference.id || ':' || v_name_key || ':' || p_phone, 0)
    );
  end if;

  -- 前台不能超收。
  v_registration := public.insert_registration(
    v_conference.id, p_venue_id, p_stake_id, p_ward_id, p_name, p_phone, p_email, p_line_id,
    p_portrait_consent, p_locale, p_course_ids, p_lunch_option_id,
    p_choir_part, p_services, p_printed_handbook, v_role, false
  );

  -- 其他欄位都檢查過、這筆也寫入之後才比對，例外會把剛寫入的一起復原。
  -- 不先比對，免得有人故意送錯場地，不留下任何報名就能試出某個姓名與電話有沒有報名。
  if p_phone is not null and v_name_key <> '' and exists (
    select 1
    from public.registrations r
    where r.conference_id = v_conference.id
      and r.name_key = v_name_key
      and r.phone = p_phone
      and r.status = 'registered'
      and r.id <> v_registration.id
  ) then
    raise exception 'already_registered';
  end if;

  update public.submissions set registration_id = v_registration.id where key = p_submission_key;
  return v_registration;
end;
$$;

/*
 * 送出報名改成只有網站伺服器能呼叫（ADR 0009）。回應會透露某組姓名與電話有沒有報名，
 * 訪客能直接呼叫的話，可以要 PostgREST 對回傳值加篩選與轉型：沒報名的那次轉型失敗、整筆撤銷，
 * 有報名的那次回 already_registered，不留下任何紀錄就能一組一組猜電話。
 */
revoke all on function public.submit_registration from public, anon, authenticated;
grant execute on function public.submit_registration to service_role;
