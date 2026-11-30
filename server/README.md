# Servidor (Express + TypeScript)

Implementação do protocolo da turma (`../protocolo/protocolo-cliente-servidor.yaml`).
Contexto e decisões de arquitetura: `../claude.md`.

## Primeira vez (em qualquer computador)

Precisa do Node 22 ou mais novo (`node -v` para conferir).

```bash
cd server
npm install                 # instala as dependências
cp .env.example .env        # cria o .env (no Windows/cmd: copy .env.example .env); ajuste HOST/PORT se quiser
npx prisma generate         # gera o cliente do Prisma
npx prisma migrate dev      # cria o SQLite (prisma/dev.db) e aplica as migrations
npm run dev                 # sobe o servidor (e cria o ADM padrão, se não existir)
```

## Administradores (ADM)

Desde o protocolo 1.5.0, todo servidor tem o mesmo **ADM padrão**:

| Campo | Valor |
|---|---|
| `nome` | `Admin` |
| `email` | `adm@teste.com` |
| `senha` | `admin123` |

A cada inicialização, o servidor confere se existe um usuário com esse e-mail. Se não existir, cria o ADM;
se existir, não mexe em nada. É o único jeito de surgir um ADM: nenhuma rota cria ou promove (um campo `admin`
no corpo é ignorado). Se o ADM padrão for removido, ele volta na próxima inicialização. Combinado da turma:
não alterar nem remover o ADM padrão durante a avaliação.

O ADM pode listar (`GET /users`), ler, alterar e excluir qualquer usuário. Sessões continuam sendo só do dono.

Produtos (`/products`, `/products/{id}`): qualquer usuário logado lista e consulta o estoque; só o ADM cadastra,
altera (PUT/PATCH) e remove. Para um usuário comum, qualquer escrita dá `403`, exista o produto ou não.

## Reservas de pedido (`/orders`)

Qualquer usuário logado (comum ou ADM) reserva unidades de um produto por **180 segundos**:

| Rota | O que faz | Status |
|---|---|---|
| `GET /orders` | Lista as reservas ativas do dono do token | 200, 401 |
| `POST /orders` `{produtoId, quantidade}` | Reserva e desconta o estoque na hora | 201, 400, 401, 404, 409 |
| `GET /orders/{id}` | Consulta a reserva | 200, 400, 401, 403 |
| `PUT`/`PATCH /orders/{id}` `{quantidade}` | Muda a quantidade (o prazo não é renovado) | 200, 400, 401, 403, 409 |
| `DELETE /orders/{id}` | Cancela e devolve o estoque | 204, 400, 401, 403 |

- **Só o dono** acessa a reserva, nem o ADM. Reserva de outro, inexistente, expirada ou cancelada dá `403`
  (essas rotas nunca dão `404`).
- **Estoque disponível:** a `quantidade` de `/products` já vem descontada das reservas ativas. No banco fica o
  estoque bruto e o disponível é calculado (bruto menos as reservas ativas), então a reserva que expira sai da
  conta sozinha, sem temporizador. Quando o ADM define a quantidade de um produto, está definindo o disponível,
  e as reservas continuam valendo.
- **Atomicidade:** tudo que confere e altera o estoque de um produto passa por uma fila em memória por produto
  (`src/services/product-lock.ts`). Com 1 unidade e 20 pedidos simultâneos, só um recebe `201`.
- Remover o usuário ou o produto apaga as reservas dele. Logout não mexe nas reservas.

```bash
curl -i -X POST http://localhost:8080/api/v1/orders \
  -H "Authorization: Bearer <token>" \
  -d '{"produtoId":1,"quantidade":2}'
```

## Testes automatizados

```bash
npm test                    # roda todos (Vitest + Supertest)
npm run test:watch          # reexecuta ao salvar
```

Os testes sobem o app em memória e usam um banco só deles (`prisma/test.db`), recriado a cada execução, então
o `dev.db` não é tocado. A expiração é testada trocando o relógio do servidor (`clock` em
`src/services/reservation-time.ts`), sem esperar 3 minutos. Cobrem as reservas (os casos do
`conformidade-reservas.md` do protocolo, inclusive concorrência) e as mudanças da 1.5.0.

## Rodando

```bash
npm run dev                 # desenvolvimento, recarrega ao salvar
# ou
npm run build && npm start  # versão compilada
```

Escuta em `0.0.0.0:8080` por padrão, então colegas na mesma rede acessam pelo seu IP.

```bash
curl -i -X POST http://localhost:8080/api/v1/users \
  -H "Content-Type: application/json" \
  -d '{"nome":"João da Silva","email":"aluno@exemplo.com","senha":"senha123"}'

curl -i -X POST http://localhost:8080/api/v1/sessions \
  -H "Content-Type: application/json" \
  -d '{"email":"aluno@exemplo.com","senha":"senha123"}'
```

O terminal vira um painel com quem está logado agora e os últimos eventos (login, logout, cadastro,
alteração, exclusão e erros), redesenhado a cada evento:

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

Com `PAINEL=off` no `.env` (ou com a saída redirecionada para arquivo) volta o log em linhas, com a stack
completa dos erros 500. Os eventos ficam só em memória: reiniciar o servidor zera o feed, mas a lista de
logados vem do banco e continua certa.

Para zerar o banco: `npm run db:reset`.

## Onde fica cada coisa

| Camada | Arquivo | Papel |
|---|---|---|
| Configuração | `src/app.ts` | Ordem global: CORS → corpo cru → `/api/v1` → 404 → error handler |
| Rotas | `src/routes.ts` | Cadeia da regra 10 por rota + 405 |
| Middlewares | `src/http/middlewares/protocol-cors.ts` | CORS em toda resposta, OPTIONS → 204 (regra 5) |
| | `src/http/middlewares/authenticate.ts` | 401 |
| | `src/http/middlewares/validate-id.ts` | 400 do id (`/users/{id}`, `/products/{id}` e `/orders/{id}`) |
| | `src/http/middlewares/ensure-owner-or-admin.ts` | 403 em `/users/{id}`: dono ou ADM, sem ir ao banco |
| | `src/http/middlewares/require-admin.ts` | 403 nas rotas só de ADM (`GET /users` e escritas de `/products`) |
| | `src/http/middlewares/load-user.ts`, `load-product.ts` | 404 |
| | `src/http/middlewares/load-own-order.ts` | 403 em `/orders/{id}`: reserva ativa do dono, senão 403 (nunca 404) |
| | `src/http/middlewares/fallbacks.ts` | 404 de rota e 405 (regra 15) |
| | `src/http/middlewares/error-handler.ts` | Único ponto que gera `{"mensagem": ...}` |
| Validação | `src/http/validation/rules.ts` | Email, Senha, Nome, NomeProduto, Descricao, Quantidade, QuantidadeReserva e produtoId do YAML (zod) |
| | `src/http/validation/schemas.ts` | LoginRequest, UserRequest, UserPatchRequest, ProductRequest, ProductPatchRequest, OrderRequest, OrderUpdateRequest |
| | `src/http/validation/parse-body.ts` | Lê o JSON cru e valida (400 do corpo) |
| Controllers | `src/http/controllers/*` | Finos: corpo → service → presenter |
| Presenters | `src/http/presenters/*` | Formato exato das respostas, nunca a senha |
| DTOs | `src/data/*` | Dados entre controller e service |
| Services | `src/services/*` | Regras de negócio (credenciais, sessões, e-mail único, reservas, ADM padrão) |
| | `src/services/reservation-time.ts` | Prazo de 180 s, formato das datas e relógio substituível nos testes |
| | `src/services/stock.ts`, `product-lock.ts` | Estoque disponível calculado e fila por produto |
| Erros | `src/errors/api-errors.ts` | Erros de domínio com status |
| Painel | `src/logging/activity-log.ts` | Painel do console: logados agora + últimos eventos |
| Ambiente | `src/env.ts` | Carrega o `.env` antes de tudo |
| Banco | `prisma/schema.prisma` | Modelos `User` (com `isAdmin`), `Session` (whitelist), `Product` (estoque bruto) e `Order` |
| Testes | `tests/*.test.ts`, `vitest.config.ts` | Testes de feature com Vitest + Supertest |

## Problemas comuns

**A página ou a API fica carregando para sempre.** Provavelmente o servidor foi suspenso com **Ctrl+Z**
em vez de encerrado com **Ctrl+C**. O processo suspenso continua segurando a porta, sem responder.
Para conferir e resolver:

```bash
lsof -nP -iTCP:8080 -iTCP:5173 -sTCP:LISTEN   # quem está nas portas
jobs                                          # no terminal onde rodou: "suspended" = Ctrl+Z
fg                                            # traz de volta; depois Ctrl+C para encerrar
```
