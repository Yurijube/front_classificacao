-- Execute no SQL Editor do Supabase UMA VEZ.
-- O coletor Python continua usando a chave secreta/service role.
-- O React usa login + chave pública e só recebe acesso pelas políticas abaixo.

alter table public.picanhas enable row level security;

drop policy if exists "pd_authenticated_select_picanhas" on public.picanhas;
create policy "pd_authenticated_select_picanhas"
on public.picanhas
for select
to authenticated
using (true);

drop policy if exists "pd_authenticated_update_picanhas" on public.picanhas;
create policy "pd_authenticated_update_picanhas"
on public.picanhas
for update
to authenticated
using (true)
with check (
  status in ('PENDENTE', 'AVALIADA', 'INVALIDA')
  and (label is null or label in ('GOURMET', 'CONFRARIA', 'TRADICIONAL', 'SE'))
);

-- Permite que usuários autenticados visualizem arquivos do bucket privado picanhas.
drop policy if exists "pd_authenticated_read_storage" on storage.objects;
create policy "pd_authenticated_read_storage"
on storage.objects
for select
to authenticated
using (bucket_id = 'picanhas');
