-- Capacity only. Calendar closures for the fixed dates come from lib/market/cme-holidays.json.
-- updated_at is a conservative availability bound, never a claim of immutable historical receipts.
with bounds as (
  select '2026-12-28T17:23:49Z'::timestamptz as cutoff
), ideas as (
 select d.session_key::date as day, d.provenance,
    d.features is not null and o.standalone_qty>0 and o.outcome_status='closed' and o.net is not null and o.exit_ts<=cutoff and o.updated_at<=cutoff as settled,
    (greatest(o.exit_ts,o.updated_at) at time zone 'America/New_York')::date as available,
    d.info_cutoff<=d.decided_at as valid_clock, o.exit_reason not in ('stop','target') as other_exit,
    d.observed_at>d.info_cutoff as different_clocks
   from public.experiment_decisions d cross join bounds
   left join public.experiment_outcomes o on d.decision_key=o.decision_key and d.experiment_id=o.experiment_id
   where d.experiment_id='learner-3' and d.created_at<=cutoff and d.session_key::date < (cutoff at time zone 'America/New_York')::date
), sessions as (
 select day,row_number() over(order by day) as rn,count(*) over() / 6 as block from (select distinct day from ideas) d
), folds as (
 select i as fold,min(day) as starts,max(day) as ends from generate_series(1,5) i join sessions on rn>block*i and (i=5 or rn<=block*(i+1)) group by i
), counts as (
 select f.*,count(*) filter(where settled and day<starts) as previous,
    count(*) filter(where settled and day<starts and available<starts and
      (select count(*) from generate_series(available+1,starts,interval '1 day') g
       where extract(isodow from g) between 1 and 5 and g::date not in (date '2026-11-26', date '2026-12-25'))>=5) as eligible,
    count(*) filter(where day between starts and ends and settled and provenance='prospective') as possible_timely_test
    from folds f cross join ideas group by f.fold,f.starts,f.ends
)
select cutoff, (select count(*) from ideas) as complete_day_ideas,
   (select count(*) from ideas where settled) as resolved,
   (select count(*) from ideas where settled and other_exit) as nonbracket_exits,
   (select count(*) from ideas where not valid_clock) as after_market_decision,
   (select count(*) from ideas where different_clocks) as received_after_market_cutoff,
   (select jsonb_agg(to_jsonb(c) order by fold) from counts c) as capacity,
   (select sum(possible_timely_test) from counts where eligible>=50) as potential_timely_labels
  from bounds;
