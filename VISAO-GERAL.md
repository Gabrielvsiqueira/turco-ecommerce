# Visão geral do projeto

Resumo de **o que o projeto faz**, **como as partes conversam** e **o que existe em cada pasta e arquivo**. Para decisões de arquitetura e o porquê delas, veja `claude.md`. Para rodar, veja os
READMEs de `server/` e `client/`.

---

## 1. O que é

Trabalho prático de **Tecnologias Cliente-Servidor (UTFPR-PG)**. Cada aluno faz um **cliente** e um
**servidor** que seguem o mesmo **protocolo da turma** (um arquivo OpenAPI/YAML). No dia da
integração, qualquer cliente precisa funcionar com o servidor de qualquer colega.

A 1ª entrega cobre **autenticação** (login/logout) e **CRUD do próprio usuário**. A 2ª entrega
(protocolo 1.4.0) adiciona o papel **ADM** (administra qualquer usuário) e o **CRUD de produtos** com
estoque. A 3ª entrega (protocolo 1.6.0, passando pela 1.5.0) adiciona as **reservas de pedido** de 3 minutos
e o **ADM padrão** igual em todos os servidores. As três estão prontas no servidor e no cliente.

| Parte        | Tecnologia                                                | Papel                                                                        |
| ------------ | --------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `protocolo/` | OpenAPI 3.0.3 (YAML)                                      | O contrato. **Fonte da verdade**: se o código divergir, o código está errado |
| `server/`    | Node + Express 5 + TypeScript, Prisma (SQLite), zod       | API REST que implementa o protocolo                                          |
| `client/`    | React 19 + TypeScript + Vite, react-router, openapi-fetch | Interface no navegador que consome qualquer servidor do protocolo            |

---

## 2. Como as partes conversam

```
   ┌──────────────────────────┐        HTTP + JSON         ┌───────────────────────────┐
   │  client/ (navegador)     │  ───────────────────────►  │  server/ (Express :8080)  │
   │  React em :5173          │  Authorization: Bearer …   │  /api/v1/...              │
   │                          │  ◄───────────────────────  │                           │
   │  Servidor escolhido na   │   {…} ou {"mensagem": …}   │  SQLite (prisma/dev.db)   │
   │  tela de login (runtime) │                            │                           │
   └────────────┬─────────────┘                            └─────────────┬─────────────┘
                │ tipos gerados                       implementa as regras │
                └─────────────────►  protocolo/*.yaml  ◄───────────────────┘
```

- **Cliente e servidor nunca importam código um do outro.** O único elo é o YAML.
- O cliente fala **direto** com o servidor escolhido (pode ser o seu ou o de um colega), sem proxy.
- O servidor sempre devolve JSON. Erros sempre no formato `{"mensagem": "..."}`.

---

## 3. Funcionalidades

### 3.1 Rotas da API (servidor)

Todas começam com `/api/v1`. "Pública" = não exige token.

| Rota                       | Acesso  | O que faz                                             | Sucesso                      | Erros possíveis         |
| -------------------------- | ------- | ----------------------------------------------------- | ---------------------------- | ----------------------- |
| `POST /sessions`           | pública | Login: confere e-mail e senha e cria uma sessão nova  | `201` `{id, token, usuario}` | 400, 401                |
| `DELETE /sessions/{id}`    | token   | Logout: encerra uma sessão do próprio usuário (nem o ADM encerra a de outro). Sessão inexistente também dá 403 | `204` | 401, 403 |
| `POST /users`              | pública | Cadastro de usuário (sempre comum, `admin: false`)    | `201` `{id, nome, email, admin}` | 400, 409            |
| `GET /users`               | ADM     | Lista todos os usuários, por id crescente             | `200` `[…]`                  | 401, 403                |
| `GET /users/{id}`          | dono/ADM | Dados do usuário                                     | `200`                        | 400, 401, 403, 404      |
| `PUT /users/{id}`          | dono/ADM | Troca nome, e-mail **e** senha (os três obrigatórios) | `200`                       | 400, 401, 403, 404, 409 |
| `PATCH /users/{id}`        | dono/ADM | Troca só os campos enviados                          | `200`                        | 400, 401, 403, 404, 409 |
| `DELETE /users/{id}`       | dono/ADM | Exclui a conta e encerra **todas** as sessões dela   | `204`                        | 400, 401, 403, 404      |
| `GET /products`            | token   | Lista todos os produtos (com estoque disponível), por id crescente | `200` `[…]`     | 401                     |
| `POST /products`           | ADM     | Cadastra produto (nomes repetidos são permitidos)     | `201` `{id, nome, descricao, quantidade}` | 400, 401, 403 |
| `GET /products/{id}`       | token   | Consulta um produto e o estoque                       | `200`                        | 400, 401, 404           |
| `PUT /products/{id}`       | ADM     | Troca nome, descrição **e** quantidade (os três obrigatórios) | `200`                | 400, 401, 403, 404      |
| `PATCH /products/{id}`     | ADM     | Troca só os campos enviados (ex.: só o estoque)       | `200`                        | 400, 401, 403, 404      |
| `DELETE /products/{id}`    | ADM     | Remove o produto (e as reservas dele)                 | `204`                        | 400, 401, 403, 404      |
| `GET /orders`              | token   | Lista as reservas **ativas** do próprio usuário, por id crescente | `200` `[…]`      | 401                     |
| `POST /orders`             | token   | Reserva `quantidade` unidades de `produtoId` por 180 s e desconta do estoque | `201` `OrderResponse` | 400, 401, 404, 409 |
| `GET /orders/{id}`         | dono    | Consulta a reserva, com o tempo restante              | `200`                        | 400, 401, 403           |
| `PUT`/`PATCH /orders/{id}` | dono    | Muda a quantidade (mesmo efeito nos dois; não renova o prazo) | `200`                | 400, 401, 403, 409      |
| `DELETE /orders/{id}`      | dono    | Cancela a reserva e devolve o estoque                 | `204`                        | 400, 401, 403           |
| `OPTIONS` em qualquer rota | pública | Preflight de CORS do navegador                        | `204`                        | —                       |

Regras gerais garantidas pelo servidor (numeradas como no README do protocolo):

- **CORS (regra 5):** toda resposta, inclusive de erro, leva os três cabeçalhos `Access-Control-Allow-*`.
- **E-mail (regra 8):** salvo e comparado sempre em minúsculo, então `Ana@X.com` e `ana@x.com` são o mesmo e-mail.
- **Nome e descrição (regra 9):** espaços nas pontas são removidos antes de validar e salvar (nome do usuário,
  nome e descrição do produto).
- **Quantidade:** inteiro JSON de 0 a 1.000.000 no produto e de 1 a 1.000.000 na reserva. Texto (`"10"`),
  decimal (`1.5`) ou negativo dá `400`.
- **Senha (regra 11):** guardada como hash bcrypt e nunca devolvida em nenhuma resposta.
- **Tipos (regra 13):** número, booleano ou `null` onde se espera texto dá `400`. Nada é convertido.
- **Papel ADM (regra 4):** `admin` vem em toda resposta de usuário. Nenhuma rota muda o papel (campo
  `admin` no corpo é ignorado). O único ADM é o **padrão** (`adm@teste.com` / `admin123`), criado pelo
  servidor ao iniciar, se ainda não existir.
- **Location (regra 17):** toda resposta `201` leva o cabeçalho `Location` com o caminho do recurso criado.
- **Sessões (regra 14):** cada login cria uma sessão independente. A pessoa pode estar logada em vários lugares.
- **Rotas (regra 15):** rota inexistente dá `404`, método não suportado dá `405`.
- **Ordem dos erros (regra 10):** com vários problemas, vale o primeiro desta lista:

```
401 token → 400 id da URL → 403 sem permissão → 404 não existe → 400 corpo → 409 e-mail repetido
```

  Para o usuário comum, id de outra pessoa (exista ou não) dá sempre `403`, assim como qualquer escrita em
  produto. Para o ADM, id inexistente dá `404`.

- **Reservas (regras 18 a 23):**
  - Prazo fixo de **180 s**. `criadaEm` é truncado para o segundo, `expiraEm` = `criadaEm` + 180 s, e
    `tempoRestanteSegundos` é arredondado para cima. Em `expiraEm` a reserva deixa de existir.
  - A reserva é do **usuário** (não da sessão) e só ele a acessa, nem o ADM. Reserva de outro, inexistente,
    expirada ou cancelada dá `403`, nunca `404`.
  - A `quantidade` de `/products` é o **estoque disponível** (já descontadas as reservas ativas).
  - Com 1 unidade e vários pedidos simultâneos, **exatamente um** é aceito.
  - Ordem dos erros em `/orders/{id}`: `401 → 400 id → 403 → 400 corpo → 409 estoque`. Em `POST /orders`:
    `401 → 400 corpo → 404 produto → 409 estoque`.

Como o estoque disponível é calculado:

```
 products.quantity (bruto) ─┐
                            ├─►  disponível = bruto − soma das reservas com expiraEm > agora
 orders ativas ─────────────┘

 POST /orders      confere "pedido ≤ disponível" e cria a reserva   (fila do produto)
 DELETE /orders    apaga a reserva                                   → o disponível sobe na hora
 expiração         a reserva sai da soma sozinha                     → sem temporizador
 ADM define X      bruto = X + reservado                             → disponível = X, reservas intactas
```

### 3.2 Telas (cliente)

| Tela        | Endereço    | O que faz                                                                                                       |
| ----------- | ----------- | --------------------------------------------------------------------------------------------------------------- |
| Entrar      | `/login`    | Escolhe o **servidor** (ip:porta) e faz login. Mostra avisos como "Conta criada", "Você saiu", "Sessão expirou" |
| Criar conta | `/cadastro` | Escolhe o servidor e cadastra. Se o e-mail já existe (409), oferece um link para entrar com ele                 |
| Perfil      | `/perfil`   | Mostra os dados, edita (envia só o que mudou), **Sair** e **Excluir conta** (com confirmação)                   |
| Usuários    | `/usuarios` | **Só ADM.** Lista todos os usuários (`GET /users`) com id, nome, e-mail e papel                                  |
| Usuário     | `/usuarios/:id` | **Só ADM.** A mesma tela de perfil para outra conta: edita e exclui (sem "Sair"; excluir volta para a lista) |
| Produtos    | `/produtos` | Qualquer logado. Lista os produtos com descrição e estoque ("Esgotado" quando é 0). ADM vê **Novo produto** |
| Produto     | `/produtos/:id` | Consulta o estoque e **Reservar** (qualquer logado; 409 avisa que faltou estoque). O ADM vê também o formulário de edição (envia só o que mudou, via PATCH) e **Remover** (com confirmação) |
| Minhas reservas | `/reservas` | Reservas ativas (`GET /orders`) com contagem regressiva em cada linha; a que expira sai da lista |
| Reserva     | `/reservas/:id` | Contagem regressiva, **Alterar quantidade** (PUT, sem renovar o prazo) e **Cancelar** (com confirmação). 403 = a reserva não existe mais |
| Novo produto | `/produtos/novo` | **Só ADM.** Cadastra nome, descrição (opcional) e quantidade, e abre o produto criado |

Comportamentos importantes:

- O **endereço do servidor** fica salvo no navegador. Trocar de servidor descarta a sessão, porque o
  token só vale no servidor que o emitiu.
- A **sessão** (token) também fica salva: recarregar a página mantém o login.
- O **papel** vem no `usuario` do login (`admin`). O menu **Usuários**, o cadastro e a edição de produtos só aparecem para
  ADM, mas quem garante a permissão é o servidor (403). Ao abrir o perfil, o papel é relido do servidor.
  Servidor que não manda `admin` (versão antiga do protocolo) = usuário comum.
- Qualquer **401** numa tela logada encerra a sessão local e volta para o login com aviso.
- Os formulários validam com as mesmas regras do YAML só para avisar antes de enviar. **Quem decide é
  o servidor**, e a mensagem dele é sempre mostrada.
- Erros de rede (servidor fora do ar, IP errado) viram "Não foi possível conectar ao servidor".
- A **contagem regressiva** parte do `tempoRestanteSegundos` recebido e desconta o tempo decorrido desde a
  resposta. O cliente nunca compara `expiraEm` com o relógio do computador (regra 20).

### 3.3 Painel do console (terminal do servidor)

O terminal do servidor vira um painel com **quem está logado agora** e os **últimos eventos** (login,
logout, cadastro, alteração, exclusão, produtos, reservas, criação do ADM padrão, erros 500), redesenhado a cada evento. `PAINEL=off` no `.env`
volta para o log em linhas.

```
┌─ Servidor http://0.0.0.0:8080/api/v1 ──────────────────────────────────────┐
│ LOGADOS (2)                                                                │
│   Admin <adm@teste.com> (ADM) · 2 sessões                                  │
│   Maria <maria@x.com> · 1 sessão                                           │
├─ ÚLTIMOS EVENTOS ──────────────────────────────────────────────────────────┤
│ 14:25:37 ENTROU    Maria <maria@x.com> (id 2) · sessão cc358e27…           │
│ 14:26:02 ALTEROU   Admin (ADM) → Maria <maria@x.com> (id 2) · nome         │
└────────────────────────────────────────────────────────────────────────────┘
```

---

## 4. Caminho de uma requisição no servidor

Exemplo: `PATCH /api/v1/users/7` com token e corpo `{"nome": "Ana"}`.

```
requisição
   │
   ├─ protocolCors ───────────── põe os cabeçalhos CORS; se for OPTIONS, responde 204 e para
   ├─ express.raw ────────────── só guarda o corpo cru (ainda não interpreta o JSON)
   ├─ routes (/api/v1) ───────── encontra a rota PATCH /users/:id
   │     ├─ authenticate ─────── token existe e está ativo?               não → 401
   │     ├─ validateId ───────── "7" é um inteiro?                        não → 400
   │     ├─ ensureOwnerOrAdmin ─ 7 é do dono do token, ou ele é ADM?     não → 403
   │     ├─ loadUser ─────────── usuário 7 existe no banco?               não → 404
   │     └─ userController.update
   │           ├─ parseBody ──── JSON válido e dentro das regras do YAML?  não → 400
   │           ├─ userService ── e-mail já é de outra pessoa?              sim → 409
   │           └─ presentUser ── monta {id, nome, email, admin} (sem senha) → 200
   │
   └─ errorHandler ───────────── qualquer erro lançado acima vira {"mensagem": "..."}
```

Por que o JSON só é lido no controller: pela regra 10, um corpo inválido só pode dar 400 **depois**
de checar token, id, dono e existência. Se fosse lido antes, um corpo ruim responderia 400 no lugar
de 401 ou 403.

---

## 5. Pastas e arquivos

### 5.1 Raiz

| Caminho                                     | O que é                                                                         |
| ------------------------------------------- | ------------------------------------------------------------------------------- |
| `claude.md`                                 | Contexto do projeto: decisões, armadilhas do protocolo, status e como trabalhar |
| `VISAO-GERAL.md`                            | Este arquivo                                                                    |
| `protocolo/protocolo-cliente-servidor.yaml` | Cópia local do protocolo da turma (v1.6.0). Fonte da verdade                    |
| `server/`                                   | API                                                                             |
| `client/`                                   | Interface web                                                                   |

### 5.2 `server/`: API em Express

```
server/
├── .env / .env.example     configuração (banco, host, porta). .env não vai pro git
├── package.json            dependências e scripts (dev, build, start, db:migrate, db:reset, test)
├── tsconfig.json           configuração do TypeScript
├── vitest.config.ts        configuração dos testes (banco prisma/test.db, um arquivo por vez)
├── tests/                  testes de feature (Vitest + Supertest)
├── prisma/
│   ├── schema.prisma       modelos do banco (User, Session, Product, Order)
│   ├── migrations/         histórico de alterações do banco, em SQL
│   └── dev.db              o banco SQLite (não vai pro git)
└── src/
    ├── server.ts           ponto de entrada: sobe o servidor na porta configurada
    ├── app.ts              monta o Express: ordem dos middlewares globais
    ├── routes.ts           todas as rotas e a cadeia de middlewares de cada uma
    ├── config.ts           lê HOST e PORT do ambiente
    ├── database/           conexão com o banco
    ├── data/               DTOs: formatos de dados entre camadas
    ├── errors/             erros de domínio (400, 401, 403, 404, 405, 409)
    ├── services/           regras de negócio
    ├── logging/            log de atividade de sessões
    ├── types/              tipos extras do Express
    └── http/               tudo que é específico de HTTP
        ├── middlewares/    etapas da cadeia de cada requisição
        ├── validation/     leitura e validação do corpo JSON
        ├── controllers/    recebem a requisição e devolvem a resposta
        └── presenters/     formato exato das respostas do protocolo
```

**Banco: `prisma/schema.prisma`**

| Modelo    | Tabela     | Campos                                                            | Observação                                             |
| --------- | ---------- | ----------------------------------------------------------------- | ------------------------------------------------------ |
| `User`    | `users`    | `id` (inteiro), `name`, `email` (único), `password` (hash), `isAdmin`, datas | No protocolo, `name` aparece como `nome` e `isAdmin` como `admin` |
| `Session` | `sessions` | `id` (UUID), `tokenHash` (único), `userId`, `createdAt`           | Cada linha é uma sessão ativa. Logout = apagar a linha |
| `Product` | `products` | `id` (inteiro), `name`, `description`, `quantity`, datas          | No protocolo: `nome`, `descricao`, `quantidade`. `quantity` é o estoque **bruto**; sai o disponível |
| `Order`   | `orders`   | `id` (inteiro, nunca reaproveitado), `userId`, `productId`, `quantity`, `createdAt`, `expiresAt` | Reserva. Cancelar apaga a linha; a expirada fica, mas toda consulta filtra por `expiresAt`. Remover usuário ou produto apaga as reservas (cascade) |

O token entregue no login **não fica salvo**: o banco guarda só o hash SHA-256 dele. Se o banco vazar,
os tokens continuam seguros.

**`src/`, arquivo por arquivo**

| Arquivo                                  | Responsabilidade                                                                                                                                                       |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `server.ts`                              | Garante o ADM padrão e sobe o servidor. Se a porta estiver ocupada, explica o que fazer e encerra                                                                      |
| `app.ts`                                 | Ordem global: CORS → corpo cru → rotas `/api/v1` → 404 → tratamento de erros. Desliga `X-Powered-By` e ETag                                                            |
| `routes.ts`                              | Declara cada rota com seus middlewares e o 405 para métodos não suportados                                                                                             |
| `env.ts`                                 | Carrega o `.env` antes de qualquer outro módulo (servidor e scripts)                                                                                                   |
| `config.ts`                              | `HOST` (padrão `0.0.0.0`, para colegas acessarem pelo IP), `PORT` (padrão `8080`) e `PAINEL` (`off` desliga o painel)                                                  |
| `database/prisma.ts`                     | Uma única conexão Prisma para a aplicação toda                                                                                                                         |
| `data/session-data.ts`                   | Tipos `LoginData`, `CreatedSession` e `AuthContext` (quem está autenticado, com o papel lido do banco a cada requisição)                                               |
| `data/user-data.ts`                      | Tipos `UserData` (cadastro/PUT) e `UserPatchData` (PATCH)                                                                                                              |
| `data/product-data.ts`                   | Tipos `ProductData` (cadastro/PUT), `ProductPatchData` (PATCH) e `ProductView` (produto com o estoque disponível)                                                     |
| `data/order-data.ts`                     | Tipos `OrderData` (POST), `OrderUpdateData` (PUT/PATCH) e `OrderView` (reserva com os dados atuais do produto)                                                        |
| `errors/api-errors.ts`                   | `BadRequestError`, `UnauthorizedError`, `InvalidCredentialsError`, `ForbiddenError`, `NotFoundError`, `MethodNotAllowedError`, `ConflictError`, cada um com seu status |
| `services/session.service.ts`            | Login (confere a senha e cria a sessão), busca a sessão pelo token, logout (403 se a sessão for de outro ou não existir)                                               |
| `services/user.service.ts`               | Cadastro, listagem (ADM), atualização (PUT/PATCH) e exclusão. Garante e-mail único (409), inclusive com duas requisições simultâneas. Nunca altera o papel             |
| `services/product.service.ts`            | Cadastro, listagem, atualização (PUT/PATCH) e remoção de produtos, sempre com o estoque disponível. A quantidade do ADM vira bruto = quantidade + reservado            |
| `services/order.service.ts`              | Reservas: listar as ativas, criar (404/409), alterar a quantidade (409) e cancelar, cada escrita dentro da fila do produto                                            |
| `services/stock.ts`                      | Soma das reservas ativas por produto (base do estoque disponível)                                                                                                      |
| `services/product-lock.ts`               | Fila em memória por produto: "conferir e reservar" nunca intercala com outra operação do mesmo produto                                                                |
| `services/reservation-time.ts`           | Prazo de 180 s, truncar para o segundo, formato `AAAA-MM-DDTHH:MM:SSZ`, tempo restante e o `clock` que os testes substituem                                           |
| `services/default-admin.ts`              | Cria o ADM padrão (`adm@teste.com`) na inicialização, se o e-mail ainda não existir                                                                                   |
| `services/token.ts`                      | Gera o token aleatório e calcula o hash dele                                                                                                                           |
| `logging/activity-log.ts`                | Painel do console: logados agora + últimos eventos (ENTROU, SAIU, CADASTROU, ALTEROU, EXCLUIU, PRODUTO, RESERVA, ADM, ERRO 500). Desligado nos testes. Nunca derruba a requisição |
| `types/express.d.ts`                     | Declara o que os middlewares deixam em `res.locals` (`auth`, `targetId`, `user`, `product`, `order`)                                                                  |
| `http/middlewares/protocol-cors.ts`      | CORS em toda resposta. `OPTIONS` → 204                                                                                                                                 |
| `http/middlewares/authenticate.ts`       | Lê `Authorization: Bearer <token>` e confere se a sessão existe → 401                                                                                                  |
| `http/middlewares/validate-id.ts`        | O `{id}` da URL precisa ser inteiro → 400                                                                                                                              |
| `http/middlewares/load-own-order.ts`     | Busca a reserva ativa do dono do token; de outro, inexistente, expirada ou cancelada → 403 (nunca 404, nem para o ADM)                                                |
| `http/middlewares/ensure-owner-or-admin.ts` | O `{id}` precisa ser o do dono do token, ou o dono ser ADM, conferido sem ir ao banco → 403                                                                         |
| `http/middlewares/require-admin.ts`      | Rotas exclusivas de ADM (`GET /users`, escritas de `/products`) → 403                                                                                                                           |
| `http/middlewares/load-user.ts`          | Busca o usuário no banco → 404                                                                                                                                         |
| `http/middlewares/load-product.ts`       | Busca o produto no banco → 404                                                                                                                                         |
| `http/middlewares/fallbacks.ts`          | 404 para rota inexistente e 405 para método não suportado                                                                                                              |
| `http/middlewares/error-handler.ts`      | **Único** lugar que transforma erro em resposta `{"mensagem": ...}`. Erro inesperado → 500, com o detalhe só no log                                                    |
| `http/validation/rules.ts`               | Regras de Email, Senha, Nome, NomeProduto, Descricao, Quantidade, QuantidadeReserva e produtoId do YAML (tamanho, formato, trim, tipo)                                 |
| `http/validation/schemas.ts`             | Corpos aceitos: `loginRequest`, `userRequest`, `userPatchRequest`, `productRequest`, `productPatchRequest`, `orderRequest`, `orderUpdateRequest`                       |
| `http/validation/parse-body.ts`          | Lê o JSON cru (com ou sem `Content-Type`), exige um objeto e devolve o primeiro erro encontrado                                                                        |
| `http/controllers/session.controller.ts` | `store` (login, 201) e `destroy` (logout, 204)                                                                                                                         |
| `http/controllers/user.controller.ts`    | `store` (201), `show` (200), `replace`/PUT (200), `update`/PATCH (200), `destroy` (204)                                                                                |
| `http/controllers/product.controller.ts` | `index` (200), `store` (201), `show` (200), `replace`/PUT (200), `update`/PATCH (200), `destroy` (204)                                                                 |
| `http/controllers/order.controller.ts`   | `index` (200), `store` (201 + `Location`), `show` (200), `update` (PUT e PATCH, 200), `destroy` (204)                                                                 |
| `http/presenters/user.presenter.ts`      | Model → `{id, nome, email, admin}`. Garante que a senha nunca sai                                                                                                             |
| `http/presenters/session.presenter.ts`   | Sessão criada → `{id, token, usuario}`                                                                                                                                 |
| `http/presenters/product.presenter.ts`   | Produto → `{id, nome, descricao, quantidade}`, com a quantidade disponível                                                                                             |
| `http/presenters/order.presenter.ts`     | Reserva → `{id, produto, quantidade, criadaEm, expiraEm, tempoRestanteSegundos}`, com o tempo calculado no instante da resposta                                       |

**Camadas do servidor, em uma frase cada:**

- **Middlewares** decidem se a requisição pode seguir.
- **Validação** decide se o corpo está certo.
- **Controllers** só ligam as peças.
- **Services** têm as regras de negócio e falam com o banco.
- **Presenters** decidem o formato da resposta.
- **Erros** são lançados em qualquer camada e respondidos num lugar só.

### 5.3 `client/`: interface em React

```
client/
├── index.html              página base (título, idioma pt-BR)
├── package.json            dependências e scripts (dev, build, gen:api, typecheck, lint)
├── vite.config.ts          configuração do Vite (servidor de desenvolvimento e build)
├── eslint.config.js        regras de lint
├── tsconfig*.json          configuração do TypeScript
└── src/
    ├── main.tsx            ponto de entrada: renderiza o <App />
    ├── App.tsx             rotas das telas e guardas de acesso
    ├── index.css           estilos (tema claro e escuro automático)
    ├── validation.ts       regras do YAML para validar formulários
    ├── api/                comunicação com o servidor
    ├── session/            estado global: servidor escolhido + sessão
    ├── components/         peças de interface reaproveitáveis
    ├── orders/             contagem regressiva das reservas
    └── pages/              as telas
```

| Arquivo                         | Responsabilidade                                                                                                                                      |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `main.tsx`                      | Liga o React à página                                                                                                                                 |
| `App.tsx`                       | Define `/login` e `/cadastro` (só sem sessão) e `/perfil` (só com sessão). Qualquer outro endereço vai para `/perfil`                                 |
| `index.css`                     | Visual das telas, com cores para tema claro e escuro                                                                                                  |
| `validation.ts`                 | `validateEmail`, `validateSenha`, `validateNome`, `validateNomeProduto`, `validateDescricao`, `parseQuantidade` e `parseQuantidadeReserva`, espelhando o YAML         |
| `api/schema.ts`                 | **Gerado** do YAML com `npm run gen:api`. Não editar à mão                                                                                            |
| `api/types.ts`                  | Atalhos de nomes para os tipos gerados (`UserResponse`, `SessionResponse`...)                                                                         |
| `api/client.ts`                 | `createApi`: login, logout, cadastro, usuários, produtos e reservas (listar, consultar, criar, alterar, cancelar). Converte erros em `ApiError` com mensagem pronta e avisa a sessão em caso de 401 |
| `api/server-url.ts`             | Normaliza o endereço digitado (`192.168.0.10:8080` → `http://192.168.0.10:8080`) e acrescenta `/api/v1`                                               |
| `session/storage.ts`            | Lê e grava servidor + sessão no `localStorage`, sem quebrar se ele não estiver disponível                                                             |
| `session/session-context.ts`    | Define o que a sessão oferece às telas e o hook `useSession()`                                                                                        |
| `session/SessionProvider.tsx`   | Guarda o estado (servidor, sessão, aviso de saída) e entrega um `api` já com o token                                                                  |
| `components/Field.tsx`          | `Field` e `TextAreaField`: campo com rótulo, dica e erro                                                                                                           |
| `components/Alert.tsx`          | Caixa de aviso (erro, sucesso, informação)                                                                                                            |
| `components/ServerUrlField.tsx` | Campo "Servidor" usado no login e no cadastro                                                                                                         |
| `components/Layout.tsx`         | Cabeçalho com o servidor atual (bolinha verde = logado), o menu conforme o papel (Produtos e Minhas reservas para todos, Usuários só para ADM) e a área da página        |
| `components/RouteGuards.tsx`    | `RequireAuth` (sem sessão → login, levando o aviso), `RequireGuest` (com sessão → perfil) e `RequireAdmin` (não é ADM → perfil)                       |
| `session/roles.ts`              | `isAdmin(session)`: só `admin === true` conta como ADM                                                                                                |
| `pages/LoginPage.tsx`           | Tela Entrar                                                                                                                                           |
| `pages/RegisterPage.tsx`        | Tela Criar conta, com confirmação de senha                                                                                                            |
| `pages/UserPage.tsx`            | Perfil (`/perfil`) e perfil de outro usuário para o ADM (`/usuarios/:id`): carrega, edita via PATCH, sai (só o próprio) e exclui                     |
| `pages/UsersPage.tsx`           | Lista de usuários do ADM (`GET /users`)                                                                                                               |
| `pages/ProductsPage.tsx`        | Lista de produtos (`GET /products`), com o botão Novo produto para o ADM                                                                              |
| `pages/ProductPage.tsx`         | Produto (`/produtos/:id`: consulta e Reservar para todos, edição e remoção para o ADM) e Novo produto (`/produtos/novo`), com o formulário compartilhado |
| `pages/OrdersPage.tsx`          | Minhas reservas (`GET /orders`), com a contagem de cada uma                                                                                                           |
| `pages/OrderPage.tsx`           | Reserva (`/reservas/:id`): contagem, alterar quantidade (PUT) e cancelar (DELETE); 403 mostra "reserva indisponível"                                                  |
| `orders/remaining-time.ts`      | `stamp`, `secondsLeft`, `formatSeconds` e `useNow`: contagem a partir do `tempoRestanteSegundos`, medindo o tempo decorrido com `performance.now()`                     |
| `orders/Countdown.tsx`          | Mostra o tempo restante (`2:59`), em destaque no último minuto, e "Expirada" no zero                                                                                   |

---

## 6. Comandos do dia a dia

| Onde      | Comando                              | Para quê                                                   |
| --------- | ------------------------------------ | ---------------------------------------------------------- |
| `server/` | `npm run dev`                        | Sobe a API em `:8080`, recarregando ao salvar              |
| `server/` | `npm run db:migrate`                 | Cria ou atualiza o banco depois de mudar o `schema.prisma` |
| `server/` | `npm run db:reset`                   | Apaga e recria o banco do zero                             |
| `server/` | `npm run typecheck`                  | Confere os tipos                                           |
| `server/` | `npm test`                           | Testes de feature (Vitest + Supertest) num banco separado  |
| `client/` | `npm run dev`                        | Sobe a interface em `:5173`                                |
| `client/` | `npm run gen:api`                    | Regenera os tipos depois que o YAML mudar                  |
| `client/` | `npm run typecheck` / `npm run lint` | Confere tipos e estilo de código                           |

Para **parar**, use **Ctrl+C**, nunca Ctrl+Z (ver "Problemas comuns" nos READMEs).

---

## 7. Situação atual

- [x] Servidor com todas as rotas das três entregas (protocolo 1.6.0)
- [x] Cliente com login, cadastro, perfil, usuários (ADM) e produtos, testado num navegador
- [x] Cliente com reservas (reservar, listar, contagem, alterar, cancelar)
- [x] Testes automatizados (Vitest + Supertest) das reservas e das mudanças da 1.5.0
- [ ] Reservas testadas no navegador
- [ ] Teste no navegador contra o servidor de um colega
- [ ] Testes automatizados das rotas da 1ª e da 2ª entrega
