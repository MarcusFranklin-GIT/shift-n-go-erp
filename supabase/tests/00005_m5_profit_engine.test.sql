-- Retired: replaced by 00011_sale_engine_v2.test.sql (F5).
-- The old %-based profit engine was replaced by manual typed shares in F5.
begin;
select plan(1);
select pass('old profit engine test retired — see 00011_sale_engine_v2.test.sql');
select * from finish();
rollback;
