begin;
do $$
declare address text := 'interruption-'||gen_random_uuid()::text||'@example.invalid';
begin
 insert into email_codes(email,purpose,digest,sent_at) values(address,'club.register','test-proof',now());
 if not confirm_email_code_retry(address,'club.register','test-proof','test-password','test-session') then raise exception 'registration failed'; end if;
 if not confirm_email_code_retry(address,'club.register','test-proof','other-hash','test-session') then raise exception 'retry failed'; end if;
 if (select count(*) from club_accounts where email=address)<>1 then raise exception 'duplicate account'; end if;
 if (select count(*) from audit_logs where actor=address and action='EMAIL_VERIFIED')<>1 then raise exception 'duplicate audit'; end if;
 if confirm_email_code_retry(address,'club.register','wrong-proof','other','different-session') then raise exception 'wrong proof accepted'; end if;
 delete from email_sessions where id='test-session';
 if confirm_email_code_retry(address,'club.register','test-proof','other-hash','test-session') then raise exception 'revoked session recovered'; end if;
 insert into email_codes(email,purpose,digest,sent_at) values(address,'club.reset','reset-proof',now());
 if not confirm_email_code_retry(address,'club.reset','reset-proof','new-password','reset-session') then raise exception 'reset failed'; end if;
 if not confirm_email_code_retry(address,'club.reset','reset-proof','different-password','reset-session') then raise exception 'reset retry failed'; end if;
 if (select password_hash from club_accounts where email=address)<>'new-password' then raise exception 'reset reapplied'; end if;
 if (select count(*) from email_queue where recipient=address and notice->>'kind'='changed')<>1 then raise exception 'duplicate notification'; end if;
 update email_receipts set expires_at=now()-interval '1 second' where id='reset-session';
 if confirm_email_code_retry(address,'club.reset','reset-proof','different-password','reset-session') then raise exception 'expired receipt accepted'; end if;
end $$;
select 'PASS: registration retry, single audit, invalid proof, session revocation, reset retry, single notification and receipt expiry' as test_result;
rollback;