# OrganizaIASD

Agenda da igreja e programa do culto num só lugar, feito para usar no celular.
Qualquer pessoa com o link vê e preenche os campos, as mudanças aparecem na hora
em todos os aparelhos e os avisos de comissão chegam como notificação.

**Produção:** https://v0-agendaiasd.vercel.app

## Funcionalidades

**Agenda** (`/`)
- Eventos por mês e ano, em lista ou em calendário.
- Cada evento tem um departamento (com a cor dele) e pode ter horário e local.
- Eventos marcados como **comissão** não têm departamento, ficam em destaque e geram
  lembretes por notificação.

**Departamentos** (`/departamentos`)
- Cadastro dos departamentos com nome, diretor, descrição e cor.

**Programa do Culto** (`/programa`)
- Abas **Sábado** (Culto Divino e Escola Sabatina), **Domingo**, **Quarta** e **Especiais**.
- Todos os campos são editados direto na tabela; cada campo salva sozinho.
- **Especiais** têm também **Status** e **Detalhes** (texto livre). Tocar em "Aguardando início"
  (em telas menores, no botão ▶) inicia a parte; a que estava em andamento e as anteriores
  viram "Finalizado" sozinhas.
- **Blocos** (Especiais): faixas com título que separam momentos do programa. Cada bloco tem seu
  próprio horário; arrastar a faixa pela alça (⠿) move o bloco inteiro. No banco, é uma linha de
  `program_items` com `section = 'Bloco'` e o nome em `activity`.
- **Horários automáticos:** preencha o primeiro horário e a duração de cada parte,
  e os horários seguintes são calculados (11:00 + 5 min → 11:05 …).
- **Ordem das partes:** segure a alça (⠿) da linha e arraste. A duração acompanha a atividade
  e os horários do trecho são recalculados.
- **Limpar responsáveis** apaga só os responsáveis, para reaproveitar o programa na semana seguinte.
- **Baixar** gera uma imagem do programa. No celular, **Enviar no WhatsApp** abre o menu de
  compartilhar com essa imagem.

**Para todos**
- **Tempo real:** o que alguém salva aparece nos outros aparelhos sem recarregar a página.
- **Notificações de comissão:** lembretes às 7h, 7 dias antes e 1 dia antes, com data,
  horário e local. Chegam mesmo com o app fechado, e o toque abre os detalhes na agenda.
  Comissão marcada para os próximos 7 dias também avisa na hora ("daqui a 3 dias"), e
  mudar a data, o horário ou o local, ou cancelar uma delas, avisa de novo. Agendar mais longe
  não avisa na hora. Antes das 7h, se o lembrete do dia ainda vai sair, ele já vale como aviso.
- **App instalável (PWA):** convite para adicionar à tela de início no iPhone e no Android.
- **Sem login:** ninguém precisa se identificar, e o app não registra quem fez cada mudança.
- Animação curta de abertura.

## Como ativar as notificações (para os membros)

**iPhone** (iOS 16.4 ou mais novo — no iPhone a notificação só funciona com o app instalado)
1. Abra o site no **Safari**.
2. Toque em **Compartilhar** e depois em **Adicionar à Tela de Início**.
   No iOS 27, o Compartilhar fica no menu **≡**, ao lado do endereço, e a opção aparece depois de **Ver Mais**.
3. Abra o OrganizaIASD pelo ícone na tela de início.
4. Toque em **Ativar** e depois em **Permitir**.

**Android**
1. Abra o site no **Chrome**.
2. Toque em **Instalar** no aviso que aparece (ou no menu **⋮ → Adicionar à tela inicial**).
3. Toque em **Ativar** e depois em **Permitir**.

## Tecnologias

- [Next.js 16](https://nextjs.org) (App Router) com React 19 e TypeScript
- Tailwind CSS 3 e componentes [shadcn/ui](https://ui.shadcn.com) (Radix UI)
- [SWR](https://swr.vercel.app) para busca e cache dos dados
- [Supabase](https://supabase.com): banco Postgres e Realtime (Broadcast)
- [web-push](https://github.com/web-push-libs/web-push) com chaves VAPID e service worker próprio
- [Vercel](https://vercel.com): hospedagem e agendamento do lembrete diário

## Rodando localmente

Pré-requisitos: Node.js 22 ou mais novo e [pnpm](https://pnpm.io).

```bash
pnpm install
```

Crie um arquivo `.env.local` na raiz com as variáveis da seção abaixo (no mínimo as duas
do Supabase) e inicie o servidor:

```bash
pnpm dev
```

O app abre em http://localhost:3000. Para testar o build de produção:

```bash
pnpm build && pnpm start
```

> As notificações push só funcionam em HTTPS ou em `localhost`. No iPhone, só com o app
> instalado na tela de início.

## Variáveis de ambiente

| Variável | Obrigatória | Para que serve |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | sim | URL do projeto Supabase |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | sim | Chave pública (anon) do Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | para push | Acesso do servidor à tabela `push_subscriptions` |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | para push | Chave pública VAPID (vai para o navegador) |
| `VAPID_PRIVATE_KEY` | para push | Chave privada VAPID (só no servidor) |
| `VAPID_SUBJECT` | não | Contato do remetente (`mailto:` ou `https:`). Padrão: o domínio de produção |
| `CRON_SECRET` | para o lembrete | Protege a rota `/api/push/daily` |

Sem as variáveis de push o app funciona normalmente, só não avisa com o app fechado.

Para gerar um par de chaves VAPID:

```bash
npx web-push generate-vapid-keys
```

`SUPABASE_SERVICE_ROLE_KEY`, `VAPID_PRIVATE_KEY` e `CRON_SECRET` são segredos: nunca
coloque em código, em commit ou em variável `NEXT_PUBLIC_*`.

## Banco de dados (Supabase)

Os scripts ficam em `scripts/` e são rodados no **SQL Editor** do Supabase, nesta ordem:

1. `001_create_tables.sql` — tabelas `departments`, `events`, `programs` e `program_items`
2. `002_create_admin_and_seed.sql` — libera para qualquer pessoa a edição de programas e itens já criados
3. `002_history_table.sql` — tabela `program_history` (histórico de alterações, hoje sem uso nas telas)
4. `003_push_subscriptions.sql` — tabela `push_subscriptions` (aparelhos com notificação ativa)
5. `004_event_location.sql` — coluna `events.event_location` (local do evento)
6. `005_special_program_status_details.sql` — colunas `program_items.status` e `details` (programas especiais)

> **Atenção ao montar um banco novo:** o código usa colunas que esses scripts ainda não
> criam — `events.event_time`, `events.is_comissao`, `departments.director` e
> `programs.program_type` (`sabado`, `domingo`, `quarta` ou `especial`). As políticas de `001` também exigem
> usuário autenticado para criar e apagar registros e para editar eventos e departamentos,
> e o app não usa login do Supabase.
> O banco de produção já tem esses ajustes; num banco novo, confira com o de produção
> antes de usar.

O Realtime não precisa de configuração no banco: a sincronização usa um canal de
Broadcast (`organizaiasd-sync`).

## Estrutura do projeto

```
app/
  page.tsx                 Agenda
  departamentos/           Departamentos
  programa/                Programa do Culto
  manifest.ts              Manifesto do PWA
  api/
    events/                Eventos da agenda (GET, POST, PUT, DELETE)
    departments/           Departamentos (GET, POST, PUT, DELETE)
    programs/              Programas (GET, POST, PUT, DELETE)
    programs/items/        Itens do programa: PATCH só com o que mudou
    history/               Histórico de alterações (GET, POST), sem uso nas telas
    push/subscribe/        Registra ou remove um aparelho (POST, DELETE)
    push/daily/            Lembretes de comissão, 7 dias e 1 dia antes (chamado pelo agendamento)
components/
  agenda-view.tsx          Tela da agenda
  departments-view.tsx     Tela de departamentos
  program-view.tsx         Tela do programa (abas, edição, exportação)
  program-history.tsx      Painel de histórico (sem uso)
  realtime-sync.tsx        Recarrega os dados quando outro aparelho salva
  comissao-notifier.tsx    Convite para ativar as notificações e alertas dentro do site
  install-prompt.tsx       Convite para instalar o app (iOS e Android)
  phone-login-provider.tsx Identificação por nome e telefone (sem uso)
  splash-screen.tsx        Animação de abertura
lib/
  program-utils.ts         Cálculo de horários em cascata e formatação
  export-program.ts        Gera a imagem do programa (canvas)
  realtime.ts              Canal de sincronização (Supabase Broadcast)
  push-client.ts           Assinatura de push no navegador
  comissao.ts              Quando avisar de cada comissão e o texto dos avisos
  push-server.ts           Envio de push no servidor
  history-tracker.ts       Registro no histórico (sem uso)
  supabase/                Clientes Supabase (navegador, servidor e admin)
public/
  sw.js                    Service worker (recebe e mostra as notificações)
  icons/                   Ícones do app
scripts/                   Scripts SQL do banco
vercel.json                Agendamento do lembrete diário
```

## Como algumas partes funcionam

**Tempo real.** Depois de salvar, o aparelho avisa no canal `organizaiasd-sync` o que
mudou (programas, eventos ou departamentos). Os outros aparelhos recarregam só esses
dados (departamentos recarregam também os eventos). Se o Realtime não conectar, o app
recarrega a cada 20 segundos enquanto a aba estiver visível.

**Salvamento do programa.** A tela manda para `PATCH /api/programs/items` apenas o que
mudou (`updates`, `inserts` e `deletes`), em vez de regravar o programa inteiro.

**Notificações.** Ao tocar em **Ativar**, o navegador cria uma assinatura de push que é
salva em `push_subscriptions`. O servidor envia os lembretes para todos os aparelhos;
assinaturas expiradas são removidas automaticamente. O toque na notificação abre
`/?evento=<id>`, que mostra os detalhes do evento na agenda (se a comissão foi apagada, abre
só a agenda).

**Lembrete diário.** O `vercel.json` agenda `GET /api/push/daily` todo dia às 7h
(horário de Brasília). A rota só responde com o cabeçalho
`Authorization: Bearer <CRON_SECRET>` e avisa as comissões que são
daqui a 7 dias e as de amanhã.

## Deploy

O deploy é feito pela Vercel: cada push na `main` publica em produção, e cada pull
request ganha uma prévia. As variáveis de ambiente ficam em
**Project Settings → Environment Variables** na Vercel.
