-- Session metadata only. Passwords, approvals and password changes stay in JDJS.
alter table public.jdjs_sessions add column if not exists password_approval jsonb;
grant update(password_approval) on public.jdjs_sessions to service_role;
