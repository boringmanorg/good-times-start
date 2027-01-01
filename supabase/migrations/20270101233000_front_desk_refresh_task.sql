-- The Refresh button has a Claude task of its own (owner, 1 Jan 2027): started only by its token, no schedule.
update public.front_desk_sync set routine = 'trig_01RzVXcGS33ZtH1yhST5r6dq' where hotel_id = 295;
