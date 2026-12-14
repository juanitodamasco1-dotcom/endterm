-- Legacy credential RPCs must not bypass email verification or session authentication.
revoke execute on function public.check_club_login(text,text), public.move_club_password(text,text), public.register_club_password(text,text) from public,anon,authenticated;
