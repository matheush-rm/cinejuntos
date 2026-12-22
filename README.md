# 🍿 CineJuntos

Lista de filmes e séries para casais e grupos de amigos, estilo MyAnimeList com visual inspirado na Netflix. Mobile first, funciona como app instalável no celular (PWA).

<p align="center">
  <img src="docs/inicio.png" width="200" alt="Início">
  <img src="docs/avaliacao.png" width="200" alt="Nota e avaliação">
  <img src="docs/lista.png" width="200" alt="Lista">
</p>

<sub>Capturas do modo demo, com pôsteres de teste.</sub>

**O que tem**

- Login com email e senha
- Grupos (casal, amigos, família) com código de convite
- Lista pessoal com status (assistindo, assistido, quero ver, pausado, abandonado), nota de 1 a 10, avaliação escrita, favoritos e progresso de episódios
- Lista do grupo ("queremos ver juntos") e roleta pra sortear o que assistir
- Registro de sessões: quem assistiu, quando e por quanto tempo. Assim o app calcula o **tempo juntos e o tempo sozinho** de cada pessoa
- Estatísticas: gêneros mais assistidos por pessoa, gêneros em comum, compatibilidade (%), títulos que todos já viram e que todos querem ver, mais bem avaliados e "maiores tretas" (onde as notas mais discordam)
- Sugestões: para o grupo (baseadas no gosto de vocês), a partir de um título, por tema/gênero. O que já foi visto fica de fora
- Modo claro e escuro: segue o aparelho por padrão e dá para trocar em **Perfis → Aparência**
- Trailers dentro do app: tocam sozinhos (sem som) no destaque do Início, na página do título e ao parar o mouse em cima de uma capa, e têm uma tela própria com controles
- Dados de filmes do [TMDB](https://www.themoviedb.org), em português

**Tudo grátis:** Supabase (banco Postgres + login, plano free), TMDB (API gratuita) e Vercel, Netlify ou Cloudflare Pages (hospedagem).

---

## 1. Testar no seu computador (modo demo)

Sem o Supabase configurado, o app roda em **modo demo**: tudo fica salvo só no navegador e você ganha um(a) parceiro(a) fictício(a) para testar o modo casal. Só a chave do TMDB é obrigatória.

```bash
npm install
cp .env.example .env    # preencha pelo menos a VITE_TMDB_TOKEN
npm run dev
```

## 2. Chave do TMDB (grátis)

1. Crie uma conta em https://www.themoviedb.org/signup
2. Vá em **Configurações → API** (https://www.themoviedb.org/settings/api) e peça uma chave (uso pessoal)
3. Copie o **"Token de Leitura da API"** (começa com `eyJ...`) para `VITE_TMDB_TOKEN`

## 3. Banco de dados e login (Supabase, grátis)

1. Crie um projeto em https://supabase.com (plano Free)
2. No painel, abra **SQL Editor → New query**, cole todo o conteúdo de [`supabase/schema.sql`](supabase/schema.sql) e clique em **Run**
3. Em **Project Settings → API** copie a *Project URL* para `VITE_SUPABASE_URL` e a chave *anon public* para `VITE_SUPABASE_ANON_KEY`
4. Em **Authentication → Sign In / Providers → Email**:
   - para não precisar confirmar email, desligue **Confirm email** (mais prático para uso entre vocês)
   - se mantiver ligado, coloque a URL do site em **Authentication → URL Configuration → Site URL** para o link do email funcionar

A chave *anon* pode ficar no navegador: quem protege os dados são as regras de segurança (RLS) do `schema.sql`. Cada pessoa só vê os dados de quem está nos mesmos grupos que ela.

> No plano grátis, o Supabase pausa o projeto depois de 7 dias sem nenhum acesso. É só entrar no painel e clicar em "Restore" (os dados não se perdem).

## 4. Publicar (Vercel, grátis)

1. Suba este projeto para um repositório no GitHub
2. Em https://vercel.com → **Add New → Project** → importe o repositório (o Vercel detecta o Vite sozinho)
3. Em **Environment Variables**, adicione as três variáveis do `.env`
4. Clique em **Deploy**. Pronto: o link `https://seu-app.vercel.app` funciona no celular dos dois

Também funciona no **Netlify** ou no **Cloudflare Pages**: comando de build `npm run build`, pasta `dist`. O arquivo `public/_redirects` já cuida das rotas.

**Instalar no celular:** abra o site e use "Adicionar à tela de início" (iPhone: botão compartilhar; Android: menu do Chrome).

## Como usar

1. Cada um cria a sua conta
2. Um de vocês cria o grupo (tela do avatar no canto, depois **Novo grupo**) e compartilha o **código de convite** que aparece na aba Grupo
3. A outra pessoa entra com **Tenho um código**
4. Abra um filme e toque em **Registrar que assistimos**. Marque quem estava junto: isso alimenta o tempo juntos ou sozinho e já atualiza a lista de cada um
5. Dê sua nota e escreva sua avaliação. Na página do filme aparece o que o grupo achou

## Estrutura

```
supabase/schema.sql    tabelas, funções e regras de segurança
src/lib/tmdb.js        acesso à API de filmes
src/lib/api.js         acesso ao Supabase
src/lib/demo.js        backend local do modo demo
src/lib/stats.js       cálculos de tempo, gêneros, compatibilidade
src/lib/theme.js       modo claro, escuro ou automático
src/pages/             telas (Início, Buscar, Título, Trailer, Lista, Sugestões, Grupo, Perfis)
```
