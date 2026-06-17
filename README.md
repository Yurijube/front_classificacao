# Avaliação de Picanhas — React + TypeScript

Substitui a interface Streamlit por uma aplicação React/Vite. O coletor Python continua igual e continua inserindo as imagens e registros no Supabase.

## 1. Segurança importante

No React use somente a chave pública/publishable (`sb_publishable_...` ou a antiga `anon`).

**Nunca coloque `SUPABASE_SECRET_KEY`, `service_role` ou `sb_secret_...` em `.env.local` do React**, pois tudo que começa com `VITE_` vai para o navegador.

## 2. Criar usuário do P&D

No Supabase:

1. Authentication → Users → Add user.
2. Cadastre e-mail e senha do avaliador.

## 3. Executar as políticas

No Supabase, abra SQL Editor e execute o arquivo `supabase_policies.sql` uma vez. Ele permite que usuários autenticados leiam/atualizem `public.picanhas` e visualizem imagens do bucket privado `picanhas`.

## 4. Configurar o `.env.local`

Na raiz do projeto, copie `.env.example` para `.env.local` e preencha:

```env
VITE_SUPABASE_URL=https://yfgglzcunyjarzzharyr.supabase.co
VITE_SUPABASE_ANON_KEY=sb_publishable_COLE_AQUI
VITE_SUPABASE_BUCKET=picanhas
```

No Supabase, a chave pública fica em Project Settings → API Keys.

## 5. Rodar pelo VS Code

Abra esta pasta no VS Code. No terminal integrado:

```bash
npm install
npm run dev
```

Abra o endereço mostrado pelo Vite, normalmente `http://localhost:5173`.

## 6. Fluxo

1. Faça login com um usuário criado no Supabase Auth.
2. O app busca registros com `status = PENDENTE`.
3. Cria uma URL temporária para a imagem no bucket privado.
4. O P&D escolhe GOURMET, CONFRARIA, TRADICIONAL ou SE.
5. Ao salvar, atualiza `status`, `label`, `evaluator`, `notes` e `evaluated_at`.
6. O botão “Imagem inválida” grava `status = INVALIDA`.

## 7. Publicar depois

Esse projeto pode ser publicado no Vercel. Cadastre no Vercel as mesmas três variáveis `VITE_SUPABASE_*`. Como o navegador usa somente a chave pública e o acesso é protegido por login/RLS, a chave secreta continua apenas no Python coletor.
