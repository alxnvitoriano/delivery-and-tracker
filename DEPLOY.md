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
   cole `DATABASE_URL` e `DATABASE_URL_UNPOOLED` do passo 1.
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

## 4. Catálogo

Cadastre os produtos pelo painel do admin (`/admin/products/new`). O `npm run seed-products`
cria o catálogo de exemplo e é só para desenvolvimento: não rode contra a `production`.

## 5. Próximas versões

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

- **Plano gratuito do Render:** o serviço hiberna sem uso, e o primeiro acesso depois disso demora.
- **Região:** o Render não tem região na América do Sul. O serviço fica na Virgínia (EUA),
  e o banco em São Paulo, então cada consulta faz essa viagem.
- **E-mail:** ainda não há provedor de e-mail. Em produção, o link de "Esqueci a senha"
  não é enviado nem aparece no log; a troca de senha logado (`/account`) funciona.
- **`TRUST_PROXY`:** depois do primeiro deploy, confira se o limite de login conta por
  cliente (e não por proxy). Se o Render tiver mais de um proxy na frente, ajuste o valor.
