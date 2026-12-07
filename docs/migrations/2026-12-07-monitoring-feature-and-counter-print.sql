-- Preserve account_feature as server-only; callers can check only their own account.
CREATE OR REPLACE FUNCTION public.member_account_feature(_account uuid, _feature text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE WHEN auth.uid() IS NOT NULL AND _account IS NOT NULL
    AND public.is_account_member(_account)
    THEN public.account_feature(_account, _feature) ELSE false END
$$;
REVOKE ALL ON FUNCTION public.member_account_feature(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.member_account_feature(uuid,text) TO authenticated, service_role;

-- Change only the feature helper, preserving all role and ownership expressions.
DO $$ DECLARE p record; q text; c text; BEGIN
  FOR p IN SELECT * FROM pg_policies WHERE schemaname='public'
    AND tablename IN ('gift_cards','gift_card_events','restaurant_audit_log','marketing_campaigns','marketing_sends','qr_scans')
    AND (coalesce(qual,'') || coalesce(with_check,'')) ~ '\maccount_feature\('
  LOOP
    q := replace(p.qual, 'account_feature(', 'member_account_feature(');
    c := replace(p.with_check, 'account_feature(', 'member_account_feature(');
    EXECUTE format('ALTER POLICY %I ON public.%I%s%s',p.policyname,p.tablename,
      CASE WHEN q IS NOT NULL THEN ' USING ('||q||')' ELSE '' END,
      CASE WHEN c IS NOT NULL THEN ' WITH CHECK ('||c||')' ELSE '' END);
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.enqueue_counter_print(_id uuid,_restaurant uuid,_kind text,_payload jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE target text; r text; mode text; prior public.counter_print_jobs; bill text;
BEGIN
 IF NOT public.has_restaurant_role(_restaurant,auth.uid(),ARRAY['owner','manager','cashier','captain']::public.restaurant_role[])
    OR NOT public.account_is_live((SELECT account_id FROM public.restaurants WHERE id=_restaurant)) THEN
   RAISE EXCEPTION 'Order printing access required' USING ERRCODE='42501';
 END IF;
 IF _id IS NULL OR _kind NOT IN ('bill','kot') OR octet_length(_payload::text)>100000
    OR jsonb_typeof(_payload) NOT IN ('object','array') THEN RAISE EXCEPTION 'Invalid print request'; END IF;
 SELECT * INTO prior FROM public.counter_print_jobs WHERE id=_id;
 IF FOUND THEN
   IF prior.restaurant_id<>_restaurant OR prior.requested_by<>auth.uid() OR prior.kind<>_kind OR prior.payload<>_payload THEN
     RAISE EXCEPTION 'This print request already belongs to another command' USING ERRCODE='42501';
   END IF;
   RETURN;
 END IF;
 SELECT device_id INTO target FROM public.counter_print_routes WHERE restaurant_id=_restaurant;
 IF target IS NULL THEN RAISE EXCEPTION 'No connected counter printer has been designated'; END IF;
 SELECT role::text INTO r FROM public.restaurant_members WHERE restaurant_id=_restaurant AND user_id=auth.uid();
 IF _kind='bill' THEN
   bill := nullif(_payload->>'uid','');
   IF bill IS NULL OR jsonb_typeof(_payload)<>'object' THEN RAISE EXCEPTION 'Save the bill before requesting a print'; END IF;
   IF NOT EXISTS(SELECT 1 FROM public.restaurant_records WHERE restaurant_id=_restaurant AND kind='order' AND record_id=bill AND NOT deleted) THEN
     RAISE EXCEPTION 'The bill must finish syncing before printing';
   END IF;
   IF r IN ('cashier','captain') THEN
     SELECT coalesce(payload #>> ARRAY['rolePolicy',r,'actions','billPrint'],'on') INTO mode FROM public.restaurant_records
       WHERE restaurant_id=_restaurant AND kind='settings' AND NOT deleted ORDER BY updated_at DESC LIMIT 1;
     IF mode='off' THEN RAISE EXCEPTION 'Printing bills is switched off for this role' USING ERRCODE='42501'; END IF;
     IF mode='pin' AND NOT public.use_staff_approval(_payload->>'printApproval','print',_restaurant,auth.uid(),bill) THEN
       RAISE EXCEPTION 'Printing this bill needs a current online admin approval' USING ERRCODE='42501';
     END IF;
   END IF;
 END IF;
 IF (SELECT count(*) FROM public.counter_print_jobs WHERE requested_by=auth.uid() AND created_at>now()-interval '1 minute')>=60 THEN RAISE EXCEPTION 'Too many print requests'; END IF;
 INSERT INTO public.counter_print_jobs(id,restaurant_id,requested_by,target_device,kind,payload)
 VALUES(_id,_restaurant,auth.uid(),target,_kind,_payload) ON CONFLICT(id) DO NOTHING;
END $$;

-- Number the authoritative saved bill inside the claim transaction, before any paper prints.
-- A claimed job is never replayed; failures roll back both numbering and the claim.
CREATE OR REPLACE FUNCTION public.claim_counter_print(_restaurant uuid,_device text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE job public.counter_print_jobs; saved public.restaurant_records; r text; sender text;
  policy jsonb; mode text; sender_mode text; appr uuid; numbered jsonb; no text;
BEGIN
 IF NOT public.has_restaurant_role(_restaurant,auth.uid(),ARRAY['owner','manager','cashier']::public.restaurant_role[])
   OR NOT EXISTS(SELECT 1 FROM public.terminals WHERE restaurant_id=_restaurant AND device_id=_device AND user_id=auth.uid() AND app='pos' AND status='active')
   OR NOT EXISTS(SELECT 1 FROM public.counter_print_routes WHERE restaurant_id=_restaurant AND device_id=_device)
   OR NOT public.account_is_live((SELECT account_id FROM public.restaurants WHERE id=_restaurant)) THEN RETURN NULL; END IF;
 SELECT * INTO job FROM public.counter_print_jobs WHERE restaurant_id=_restaurant AND target_device=_device AND status='pending'
   ORDER BY created_at LIMIT 1 FOR UPDATE SKIP LOCKED;
 IF job.id IS NULL THEN RETURN NULL; END IF;
 IF job.kind='bill' THEN
   SELECT * INTO saved FROM public.restaurant_records WHERE restaurant_id=_restaurant AND kind='order'
     AND record_id=job.payload->>'uid' AND NOT deleted FOR UPDATE;
   IF NOT FOUND OR coalesce(saved.payload->>'status','') NOT IN ('held','settled') THEN RAISE EXCEPTION 'The bill is no longer available for printing'; END IF;
   SELECT payload INTO policy FROM public.restaurant_records WHERE restaurant_id=_restaurant AND kind='settings' AND NOT deleted ORDER BY updated_at DESC LIMIT 1;
   SELECT role::text INTO r FROM public.restaurant_members WHERE restaurant_id=_restaurant AND user_id=auth.uid();
   SELECT role::text INTO sender FROM public.restaurant_members WHERE restaurant_id=_restaurant AND user_id=job.requested_by;
   IF sender IS NULL OR sender NOT IN ('owner','manager','cashier','captain') THEN RAISE EXCEPTION 'The requesting staff member no longer has printing access' USING ERRCODE='42501'; END IF;
   mode := CASE WHEN r IN ('owner','manager') THEN 'on' ELSE coalesce(policy #>> ARRAY['rolePolicy',r,'actions','billPrint'],'on') END;
   sender_mode := CASE WHEN sender IN ('owner','manager') THEN 'on' ELSE coalesce(policy #>> ARRAY['rolePolicy',sender,'actions','billPrint'],'on') END;
   IF mode='off' OR sender_mode='off' THEN RAISE EXCEPTION 'Printing bills is switched off for this role' USING ERRCODE='42501'; END IF;
   IF sender_mode='pin' OR (mode='pin' AND sender NOT IN ('owner','manager')) THEN
     IF NOT public.use_staff_approval(job.payload->>'printApproval','print',_restaurant,job.requested_by,saved.record_id) THEN
       RAISE EXCEPTION 'The waiter print approval has expired or belongs to another bill' USING ERRCODE='42501';
     END IF;
   END IF;
   numbered := saved.payload;
   IF coalesce(trim(numbered->>'billNo'),'')='' AND numbered->>'status'='held' THEN
     IF mode='pin' THEN
       INSERT INTO public.settle_approvals(restaurant_id,user_id,purpose,bill_key)
         VALUES(_restaurant,auth.uid(),'print',saved.record_id) RETURNING id INTO appr;
       numbered := numbered || jsonb_build_object('printApproval',appr);
     END IF;
     no := public.allocate_restaurant_number(_restaurant,'POS',saved.record_id::uuid);
     numbered := numbered || jsonb_build_object('billNo',no,'numberRequestId',saved.record_id);
     PERFORM set_config('xtsy.device',_device,true);
     UPDATE public.restaurant_records SET payload=numbered,updated_by=auth.uid(),updated_at=clock_timestamp()
       WHERE restaurant_id=_restaurant AND kind='order' AND record_id=saved.record_id RETURNING * INTO saved;
   END IF;
   IF coalesce(trim(saved.payload->>'billNo'),'')='' THEN RAISE EXCEPTION 'The bill has no accepted official number'; END IF;
   job.payload := saved.payload || jsonb_build_object('uid',saved.record_id);
 END IF;
 UPDATE public.counter_print_jobs SET status='claimed',claimed_at=now() WHERE id=job.id;
 RETURN jsonb_build_object('id',job.id,'kind',job.kind,'payload',job.payload);
END $$;
REVOKE ALL ON FUNCTION public.enqueue_counter_print(uuid,uuid,text,jsonb),public.claim_counter_print(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.enqueue_counter_print(uuid,uuid,text,jsonb),public.claim_counter_print(uuid,text) TO authenticated;
NOTIFY pgrst,'reload schema';