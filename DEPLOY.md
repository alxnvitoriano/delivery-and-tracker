# Publicação (Render + Neon)

O MucuriFood roda em **um serviço web só** no Render: o Express responde a API em `/api`
e entrega o build do front (React/Vite) no resto das rotas. Front e API ficam na mesma
origem, então não há CORS entre domínios e o cookie de sessão continua `SameSite=strict`.
A configuração do serviço está em [`render.yaml`](render.yaml).

## 1. Banco (Neon, branch `production`)

A branch `production` do projeto `mucurifood` já tem todas as migrations aplicadas
(6, em 15/12/2026) e está vazia. No console da Neon, em **Connect**, escolha a branch
`production` e copie duas conexões:

- **DATABASE_URL**: a com pooler (host com `-pooler`), usada pelo app;
- **DATABASE_URL_UNPOOLED**: a direta (sem `-pooler`), usada pelo Prisma no build e nas migrations.

Nunca coloque essas URLs no git nem em arquivos do projeto.

## 2. Serviço no Render

1. Com o `render.yaml` já na `main`, entre no Render e conecte sua conta do GitHub.
2. **New → Blueprint** e escolha o repositório `delivery-and-tracker`.
3. O Render lê o `render.yaml` e pede os valores marcados com `sync: false`:
   cole `DATABASE_URL` e `DATABASE_URL_UNPOOLED` do passo 1, e as cinco do
   Mercado Pago (passo 2.1). Sem o Mercado Pago, deixe as cinco vazias: as lojas
   aceitam só pagamento na entrega.
   O `JWT_ACCESS_SECRET` é gerado pelo próprio Render.
4. Confirme. O primeiro build instala e compila o front e o servidor (alguns minutos).
5. Teste `https://<nome-do-serviço>.onrender.com/api/health`: deve responder
   `{"success":true,"data":{"status":"ok"}}`. Depois abra a raiz do site.

O que o `render.yaml` define:

| Variável | Valor | Por quê |
| --- | --- | --- |
| `NODE_ENV` | `production` | cookie `Secure`, HSTS, validações de produção |
| `CLIENT_DIST_DIR` | `../client/dist` | o servidor entrega o front |
| `TRUST_PROXY` | `1` | o Render fica na frente do app; o limite por IP precisa do IP do cliente |
| `JWT_ACCESS_SECRET` | gerado | trocar encerra as sessões abertas |
| `NODE_VERSION` | `24` | a mesma versão do CI |

`CORS_ORIGINS` e `APP_URL` podem ficar vazios: no Render valem a URL pública do serviço.
Com domínio próprio, defina os dois com o domínio (ex.: `https://mucurifood.com.br`).

### 2.1 Mercado Pago (Pix e cartão online, com divisão automática)

Em cada pagamento online, o Mercado Pago separa o dinheiro na hora: a taxa de serviço
(R$ 0,99) vai para a conta da **plataforma** e o resto para a conta da **loja**. Para isso,
cada loja autoriza a própria conta uma vez, em **Minha loja → Receber online**. Loja sem
conta conectada só oferece pagamento na entrega.

**Uma vez, na conta do Mercado Pago da plataforma:**

1. No [painel de desenvolvedores](https://www.mercadopago.com.br/developers/panel/app), crie
   uma aplicação **Pagamentos online → Checkout Transparente (API de Pagamentos)**, no modelo
   **Marketplace**.
2. Nos detalhes da aplicação:
   - **URLs de redirecionamento**: `https://<site>/conectar-mercado-pago`, exatamente assim,
     sem barra no fim. `<site>` é o domínio do `APP_URL`;
   - deixe o **PKCE desligado** (o servidor não envia o `code_verifier`).
3. Em **Credenciais de produção**, copie para o painel da hospedagem:
   - *Public Key* → `MERCADO_PAGO_PUBLIC_KEY`
   - *Client ID* → `MERCADO_PAGO_CLIENT_ID`
   - *Client Secret* → `MERCADO_PAGO_CLIENT_SECRET`

   O *Access Token* da plataforma não é usado: cada cobrança usa a autorização da loja.
4. Gere a `MERCADO_PAGO_TOKEN_KEY`, que cifra no banco a autorização das lojas:
   `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`.
   Guarde uma cópia: se ela mudar, todas as lojas precisam conectar de novo, e os estornos
   de pedidos antigos param até lá.
5. Em **Webhooks → Configurar notificações**, modo produção:
   - URL: `https://<site>/api/payments/webhook`
   - evento: **Pagamentos**
   - salve e copie a **assinatura secreta** para `MERCADO_PAGO_WEBHOOK_SECRET`.
6. No Vercel, preencha também a `CRON_SECRET` (Production): é a senha da tarefa que confere
   os pagamentos pendentes. Gere com o mesmo comando do passo 4; não reaproveite a chave.
7. Redeploy. O log de início mostra `Pagamento online (Mercado Pago): ligado`.

**Em cada loja:** o lojista entra em **Minha loja → Receber online → Conectar Mercado Pago**,
entra com a conta **da loja** (diferente da conta da plataforma, com a identidade já
verificada no Mercado Pago) e autoriza. Entrar com a conta errada manda o dinheiro para a
conta errada: confira o número da conta que aparece no painel.

**Antes de abrir para os clientes**, faça um pedido real de valor baixo em cada forma de
pagamento e confira as duas contas:

- um **Pix pago por outro banco** (não pelo app do Mercado Pago). A documentação da divisão
  fala em pagamentos com saldo entre contas do Mercado Pago, e só um Pix de fora confirma
  que o caso mais comum funciona;
- um cartão de crédito;
- o cancelamento de um deles, para ver o estorno sair das duas contas.

Como funciona: o pedido online nasce *aguardando pagamento* e só aparece para a loja
depois de pago. Um Pix não pago em 30 minutos (`PIX_EXPIRATION_MINUTES`) e um cartão
recusado cancelam o pedido. Além do webhook e da página do pedido, o servidor confere
sozinho os pagamentos pendentes: a cada minuto no Render, a cada 15 minutos no Vercel.

- **Tarifa do Mercado Pago:** sai da parte da loja. A plataforma recebe a taxa inteira.
- **Estorno:** cancelar um pedido pago devolve o valor inteiro ao cliente, tirando de cada
  conta a parte dela; um pagamento aprovado depois do cancelamento também é estornado,
  quando chega o aviso do Mercado Pago. Se a loja não tiver saldo, o estorno falha e o pedido
  mostra **Estorno pendente**: a loja (ou o admin) põe saldo e tenta de novo pelo detalhe do
  pedido.
- **Validade da autorização:** 180 dias, renovada sozinha a partir do 150º quando a loja usa
  o pagamento online. Uma loja parada por mais tempo, ou que revogue o acesso no Mercado
  Pago, volta para o pagamento na entrega até conectar de novo.
- **Troca de conta:** os estornos de pedidos antigos continuam saindo da conta que recebeu.
- **Limite de tentativas:** cada cliente faz até 10 pedidos em 15 minutos. Depois de 5 cartões
  recusados em 1 hora (ou 20 vindos do mesmo IP), só o cartão fica bloqueado, até a hora
  acabar; o Pix e o pagamento na entrega continuam. Segura quem usa a loja para testar
  cartões roubados. Os números ficam em `rateLimit`, no `server/src/config/env.ts`.

**Testes locais:** use as credenciais de *teste* da aplicação no `server/.env`, com
`MERCADO_PAGO_TEST_MODE=true`, e conecte uma **conta vendedora de teste** (painel → Contas de
teste). No cartão, use os
[cartões de teste](https://www.mercadopago.com.br/developers/pt/docs/checkout-api-payments/additional-content/your-integrations/test/cards)
com o titular `APRO` (aprovado) ou `OTHE` (recusado) e, no cliente da loja, o e-mail de uma
**conta compradora de teste**. O webhook não chega no `localhost`: a página do pedido consulta
o Mercado Pago sozinha.

### 2.2 E-mail (Brevo)

Sem provedor, o site funciona, mas não envia o link de "Esqueci a senha" nem os avisos
de pedido. Para ligar:

1. Crie uma conta gratuita no [Brevo](https://www.brevo.com).
2. Em **Remetentes e domínios → Remetentes**, adicione o e-mail da loja que vai enviar
   (pode ser um Gmail) e confirme pelo link que chega nele.
3. Em **SMTP & API → API Keys**, gere uma chave.
4. No Render, preencha `BREVO_API_KEY` com a chave e `MAIL_FROM_EMAIL` com o remetente
   confirmado (`MAIL_FROM_NAME` é opcional; o padrão é `MucuriFood`).
5. Redeploy. O log de início mostra `E-mail (Brevo): ligado, enviando como ...`.
6. No Brevo, em **Security → Authorised IPs**, desative o bloqueio de IPs desconhecidos.
   A hospedagem muda de IP, e com o bloqueio ligado todo envio volta `401 (unauthorized)`
   com a mensagem "unrecognised IP address" no log. Liberar um IP só não basta.

O cliente recebe e-mail quando a loja recebe o pedido (o pago online, depois de pago),
quando o pedido sai para entrega (com o código de entrega) e quando é cancelado (com o
motivo da loja e o estorno, se houver). Pix vencido e cartão recusado não geram e-mail.
Uma falha no envio só vai para o log, com o código e a mensagem do Brevo: o pedido segue
normalmente.

Sem domínio próprio, parte dos e-mails pode cair no spam, porque o remetente é de um
provedor gratuito (Gmail, Hotmail...). Com um domínio, autentique-o no Brevo
(**Remetentes e domínios → Domínios**, registros DNS) e troque o `MAIL_FROM_EMAIL`
para um endereço dele; o código não muda.

**Testes locais:** com a chave no `server/.env`, os e-mails saem de verdade. Sem ela,
o terminal do servidor mostra o link de redefinição e o assunto de cada aviso.

### 2.3 Notificações de pedido novo (push)

O lojista (ou o ADMIN, nas lojas sem lojista) recebe "Pedido novo" no celular ou no
computador, mesmo com o painel fechado. Para ligar:

1. Na pasta `server`, rode uma vez `npx web-push generate-vapid-keys`.
2. No Render, preencha `VAPID_PUBLIC_KEY` e `VAPID_PRIVATE_KEY` com o par gerado. A
   privada é segredo: não vai para o Git nem para o front.
3. `VAPID_SUBJECT` é opcional: o padrão é `mailto:` + `MAIL_FROM_EMAIL` (ou o endereço
   do site). Os serviços de push usam esse contato se houver algum problema.
4. Redeploy. O log de início mostra `Notificações do painel (push): ligadas`.
5. No painel, cada aparelho toca em **Ativar notificações de pedido novo** uma vez.

Não troque o par depois: os aparelhos ativados param de receber até ativarem de novo.
No iPhone (iOS 16.4 ou mais), as notificações só funcionam com o site adicionado à Tela
de Início (Compartilhar → Adicionar à Tela de Início) e aberto por lá.

### 2.4 Fotos dos produtos e logos (Vercel Blob)

O lojista escolhe a foto no celular ou no computador; o navegador a reduz (até 1200 px,
em JPG, sem a localização GPS) e o servidor a guarda no
[Vercel Blob](https://vercel.com/docs/vercel-blob). Sem o armazenamento, o painel mostra só
o campo de link. Para ligar:

1. No Vercel, em **Storage**, crie um armazenamento **Blob** com acesso **público**, na
   região **São Paulo (gru1)**. Nem o acesso nem a região mudam depois.
2. **App no Vercel:** conecte o armazenamento ao projeto, só no ambiente Production. O
   Vercel cria a `BLOB_STORE_ID`, e o acesso usa um token que ele mesmo renova.
   **App no Render:** copie a chave de leitura e escrita do armazenamento para a
   `BLOB_READ_WRITE_TOKEN`. Ela é segredo: não vai para o Git.
3. Redeploy. O log de início mostra `Envio de fotos (Vercel Blob): ligado`.

Se o acesso sem chave falhar no Vercel (o log mostra `[fotos] Falha ao guardar a foto`),
marque **Add a read-write token env var** na conexão do armazenamento com o projeto: com a
`BLOB_READ_WRITE_TOKEN` presente, o servidor usa a chave.

Cada foto tem até 2 MB (JPG, PNG ou WebP), e cada usuário envia até 100 por hora. A foto
trocada **não é apagada**: os pedidos antigos guardam o endereço dela. Para os testes
locais, use outro armazenamento, com a chave no `server/.env`.

## 3. Primeiro administrador

O site não deixa criar ADMIN pelo cadastro público. Rode o script na sua máquina,
apontando só este comando para a `production` (o `.env` continua na `dev`):

```powershell
# PowerShell, dentro de server/
$env:DATABASE_URL = "<DATABASE_URL da production>"
npm run create-admin -- --name "Seu Nome" --email voce@exemplo.com
Remove-Item Env:DATABASE_URL
```

A senha é pedida no terminal, sem aparecer na tela. Não use `ADMIN_PASSWORD` aqui,
para ela não ficar no histórico do terminal.

## 4. Endereço da loja

A plataforma tem várias lojas. A migration `20261219120000_multi_store` cria a loja 1
(MucuriFood: ativa, aberta, entrega de R$ 4,99 e grátis acima de R$ 60) e passa para ela
os produtos, pedidos e entregadores que já existiam. Cada loja tem a própria taxa de
entrega, o valor para o frete grátis e o pedido mínimo; o carrinho é de uma loja só.

Enquanto não existe o painel do lojista, o painel do admin cuida da loja 1 (a loja
principal). Em **Endereço da loja** (`/admin/store`): busque a rua, confira o
número e arraste o alfinete até a porta. As rotas até os clientes saem desse ponto, e
a busca de ruas do cadastro de endereço procura primeiro em volta dele. Sem o endereço
da loja, o cliente não vê a rota antes de o entregador sair.

A busca de CEP (ViaCEP), de ruas (Photon, do OpenStreetMap) e as rotas (OSRM) usam os
serviços públicos, sem chave: a API guarda as respostas (CEP por 7 dias, busca por 24 h,
rota por 30 min) e limita cada usuário a 40 buscas por minuto. São serviços de uso
moderado, sem garantia: se a loja crescer, troque por servidores próprios ou pagos com
`GEO_CEP_URL`, `GEO_SEARCH_URL` e `GEO_ROUTE_URL` (ver `server/.env.example`).

## 5. Catálogo

Cadastre os produtos pelo painel do admin (`/admin/products/new`). O `npm run seed-products`
cria o catálogo de exemplo e é só para desenvolvimento: não rode contra a `production`.

## 6. Próximas versões

- Cada merge na `main` gera um deploy novo (o Render acompanha a branch).
- **Migrations novas** vão para a `production` antes do merge do código que depende delas:

  ```powershell
  # PowerShell, dentro de server/
  $env:DATABASE_URL_UNPOOLED = "<DATABASE_URL_UNPOOLED da production>"
  npx prisma migrate status   # confira o que vai rodar
  npx prisma migrate deploy   # nunca migrate dev/reset na production
  Remove-Item Env:DATABASE_URL_UNPOOLED
  ```

## Limitações conhecidas

- **Plano gratuito da Neon:** são 100 CU-horas por mês; quando acabam, o banco fica suspenso
  até o mês seguinte e o site para. O painel de pedidos aberto consulta o banco a cada 30
  segundos e o mantém ligado: 12 horas por dia já dão ~90 CU-horas. Antes de abrir para os
  clientes, passe para o plano **Launch** (cobrado pelo uso; ligado o mês todo com 0,25 CU
  dá ~US$ 20) e acompanhe o consumo no painel da Neon.
- **Mercado Pago com o serviço hibernando:** a conferência a cada minuto só roda com o
  serviço acordado. O webhook e a abertura da página do pedido acordam o serviço e
  atualizam o pagamento, mas um Pix vencido de um pedido que ninguém abriu só é
  cancelado quando o serviço acordar.
- **Plano gratuito do Render:** o serviço hiberna sem uso, e o primeiro acesso depois disso demora.
- **Região:** o Render não tem região na América do Sul. O serviço fica na Virgínia (EUA),
  e o banco em São Paulo, então cada consulta faz essa viagem.
- **E-mail:** sem `BREVO_API_KEY`, o link de "Esqueci a senha" e os avisos de pedido
  não são enviados nem aparecem no log de produção; a troca de senha logado (`/account`)
  funciona. O plano gratuito do Brevo tem limite diário de envios.
- **`TRUST_PROXY`:** depois do primeiro deploy, confira se o limite de login conta por
  cliente (e não por proxy). Se o Render tiver mais de um proxy na frente, ajuste o valor.

## Alternativa: Vercel (serviços)

O [`vercel.json`](vercel.json) publica o mesmo repositório como **um projeto Vercel com
dois serviços** ([Services](https://vercel.com/docs/services), em beta), num domínio só:

| Serviço | Pasta | Caminho público |
|---|---|---|
| `server` (Express) | `server/` | `/api/*` |
| `client` (Vite) | `client/` | todo o resto (rotas do React caem no `index.html`) |

O front chama `/api` no mesmo domínio, então não há ligação interna (*binding*) entre os
serviços, nem CORS, e o cookie de sessão continua `SameSite=strict`. O Express recebe o
caminho completo (`/api/orders`), igual ao do Render.

1. No Vercel, importe o repositório como projeto (a raiz é a pasta do `vercel.json`).
2. Em **Settings → Environment Variables** (Production), preencha:
   - `NODE_ENV` = `production` e `TRUST_PROXY` = `1`;
   - `JWT_ACCESS_SECRET`: um texto aleatório com 32 caracteres ou mais;
   - `DATABASE_URL` e `DATABASE_URL_UNPOOLED` da branch `production` da Neon (o build
     não precisa delas: o `prisma generate` não conecta ao banco);
   - as do Mercado Pago (2.1, com a `CRON_SECRET`), do Brevo (2.2) e das notificações (2.3),
     se for usar.

   A das fotos (2.4) o Vercel cria sozinho ao conectar o armazenamento ao projeto.

   `CORS_ORIGINS` e `APP_URL` podem ficar vazios: valem o domínio de produção do projeto
   (`VERCEL_PROJECT_PRODUCTION_URL`). Deixe marcada a opção de expor as variáveis de
   sistema do Vercel.
3. Deploy. As migrations continuam manuais, como na seção 6 (`prisma migrate deploy`).
4. No Mercado Pago, o webhook passa a ser `https://<domínio>/api/payments/webhook`, e a URL
   de redirecionamento, `https://<domínio>/conectar-mercado-pago`.

Diferenças em relação ao Render, porque cada requisição roda numa função serverless:

- **Log de início:** as linhas "ligado/desligado" das seções 2.1 a 2.4 não aparecem nos
  registros do Vercel. Confira pelo próprio site (por exemplo, o botão **Escolher foto** no
  cadastro de produto).
- **Conferência dos pagamentos pendentes:** em vez do timer, uma
  [tarefa agendada](https://vercel.com/docs/schedules) (`schedules`, no `vercel.json`) chama
  `/api/payments/check` a cada 15 minutos, só no site publicado. O Vercel manda a
  `CRON_SECRET` no cabeçalho `Authorization`; sem ela no painel, a rota responde 404, nada é
  conferido e o registro mostra `Falta o CRON_SECRET`. Sem o Mercado Pago ligado, a tarefa
  responde sem tocar no banco.
- **Por que 15 minutos:** cada conferência acorda o banco, que a Neon só desliga depois de 5
  minutos parado. De 5 em 5 minutos ele nunca desligaria: 0,25 CU o mês inteiro são ~180
  CU-horas, e o plano gratuito da Neon dá 100 por mês e **suspende o banco** quando acabam. De
  15 em 15, o gasto da tarefa fica em até ~65. No plano pago (Launch), dá para baixar o
  intervalo no `vercel.json`.
- **E-mails:** o servidor espera o envio do aviso de pedido antes de responder (uma ação
  pode demorar um pouco mais), porque a função pode ser congelada logo depois da resposta.
- **Limites de tentativas** (login, cadastro, recuperação de senha...): a contagem fica
  no banco (tabela `RateLimitCounter`, com o IP só em hash), então vale igual entre as
  várias instâncias que o Vercel abre.
- **Região:** o `vercel.json` fixa as funções em São Paulo (`gru1`), perto do banco da
  Neon. Sem essa linha, o Vercel escolhe a região sozinho (nos testes, rodou nos EUA e
  cada chamada ao banco atravessava o continente). Ela vale mais que a região escolhida
  no painel; o plano Hobby aceita uma região só.
- **Render e Vercel juntos:** os dois publicam a partir da `main`. O webhook do Mercado
  Pago aponta para um só; desligue o deploy automático do que não for usado.
