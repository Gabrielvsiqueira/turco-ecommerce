import { beforeEach, describe, expect, it } from 'vitest';
import {
  api,
  auth,
  expectError,
  loginAdmin,
  newProduct,
  newUser,
  reserveOk,
  stockOf,
  type Login,
} from './helpers.js';

let admin: Login;
let a: Login;
let b: Login;
let p: number;

beforeEach(async () => {
  admin = await loginAdmin();
  a = await newUser('A');
  b = await newUser('B');
  p = await newProduct(admin, 10);
});

describe('GET /orders/{id} e GET /orders', () => {
  let created: Awaited<ReturnType<typeof reserveOk>>;

  beforeEach(async () => {
    created = await reserveOk(a, p, 2);
  });

  it('R01: o dono consulta (200) com os mesmos dados da criação', async () => {
    const res = await api().get(`/api/v1/orders/${created.id}`).set(auth(a));

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      id: created.id,
      produto: created.produto,
      quantidade: 2,
      criadaEm: created.criadaEm,
      expiraEm: created.expiraEm,
    });
    expect(res.body.tempoRestanteSegundos).toBeLessThanOrEqual(created.tempoRestanteSegundos);
  });

  it('R02/R03: outro usuário e o ADM recebem 403', async () => {
    expectError(await api().get(`/api/v1/orders/${created.id}`).set(auth(b)), 403);
    expectError(await api().get(`/api/v1/orders/${created.id}`).set(auth(admin)), 403);
  });

  it('R04: id inexistente dá 403 (nunca 404), inclusive para o ADM', async () => {
    expectError(await api().get(`/api/v1/orders/${created.id + 999}`).set(auth(a)), 403);
    expectError(await api().get(`/api/v1/orders/${created.id + 999}`).set(auth(admin)), 403);
  });

  it('R05: id mal formatado dá 400, antes da permissão', async () => {
    expectError(await api().get('/api/v1/orders/abc').set(auth(a)), 400);
    expectError(await api().get('/api/v1/orders/1.5').set(auth(b)), 400);
  });

  it('R06: sem token dá 401, antes do id mal formatado', async () => {
    expectError(await api().get(`/api/v1/orders/${created.id}`), 401);
    expectError(await api().get('/api/v1/orders/abc'), 401);
  });

  it('R07: a lista traz só as reservas ativas do dono, por id crescente', async () => {
    const second = await reserveOk(a, p, 1);

    const listA = await api().get('/api/v1/orders').set(auth(a));
    expect(listA.status).toBe(200);
    expect(listA.body.map((o: { id: number }) => o.id)).toEqual([created.id, second.id]);

    const listB = await api().get('/api/v1/orders').set(auth(b));
    expect(listB.body).toEqual([]);

    const listAdmin = await api().get('/api/v1/orders').set(auth(admin));
    expect(listAdmin.status).toBe(200);
    expect(listAdmin.body).toEqual([]);

    expectError(await api().get('/api/v1/orders'), 401);
  });

  it('R08: a reserva mostra os dados atuais do produto', async () => {
    await api().patch(`/api/v1/products/${p}`).set(auth(admin)).send({ nome: 'Produto P renomeado' });

    const res = await api().get(`/api/v1/orders/${created.id}`).set(auth(a));
    expect(res.body.produto.nome).toBe('Produto P renomeado');
  });
});

describe('PUT e PATCH /orders/{id}', () => {
  let created: Awaited<ReturnType<typeof reserveOk>>;
  const url = () => `/api/v1/orders/${created.id}`;

  beforeEach(async () => {
    created = await reserveOk(a, p, 2);
  });

  it('U01: aumentar desconta a diferença e não renova o prazo', async () => {
    const res = await api().put(url()).set(auth(a)).send({ quantidade: 3 });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ quantidade: 3, criadaEm: created.criadaEm, expiraEm: created.expiraEm });
    expect(await stockOf(a, p)).toBe(7);
  });

  it('U02: PATCH tem o mesmo efeito do PUT', async () => {
    expect((await api().patch(url()).set(auth(a)).send({ quantidade: 1 })).status).toBe(200);
    expect(await stockOf(a, p)).toBe(9);
    expect((await api().patch(url()).set(auth(a)).send({ quantidade: 3 })).status).toBe(200);
    expect(await stockOf(a, p)).toBe(7);
  });

  it('U03/U04: reduzir devolve a diferença; quantidade igual é 200 sem mudança', async () => {
    expect((await api().put(url()).set(auth(a)).send({ quantidade: 1 })).body.quantidade).toBe(1);
    expect(await stockOf(a, p)).toBe(9);

    const same = await api().put(url()).set(auth(a)).send({ quantidade: 1 });
    expect(same.status).toBe(200);
    expect(same.body.quantidade).toBe(1);
    expect(await stockOf(a, p)).toBe(9);
  });

  it('U05: aumento sem estoque dá 409 e nada muda', async () => {
    await api().put(url()).set(auth(a)).send({ quantidade: 1 });

    expectError(await api().patch(url()).set(auth(a)).send({ quantidade: 11 }), 409);
    expect((await api().get(url()).set(auth(a))).body.quantidade).toBe(1);
    expect(await stockOf(a, p)).toBe(9);
  });

  it('aumento que usa exatamente o disponível é aceito', async () => {
    expect((await api().put(url()).set(auth(a)).send({ quantidade: 10 })).status).toBe(200);
    expect(await stockOf(a, p)).toBe(0);
  });

  it('U06: quantidade inválida ou ausente dá 400 (PUT e PATCH)', async () => {
    for (const method of ['put', 'patch'] as const) {
      for (const body of [{ quantidade: 0 }, { quantidade: '2' }, { quantidade: 1.5 }, { quantidade: null }, {}]) {
        expectError(await api()[method](url()).set(auth(a)).send(body), 400);
      }
      expectError(
        await api()[method](url()).set(auth(a)).set('Content-Type', 'application/json').send('{"quantidade":'),
        400,
      );
    }
    expect(await stockOf(a, p)).toBe(8);
  });

  it('U07: produtoId no corpo é ignorado', async () => {
    const q = await newProduct(admin, 5, 'Produto Q');

    const res = await api().put(url()).set(auth(a)).send({ produtoId: q, quantidade: 2 });
    expect(res.status).toBe(200);
    expect(res.body.produto.id).toBe(p);
  });

  it('U08: a permissão é conferida antes do corpo (403, não 400)', async () => {
    expectError(await api().put(url()).set(auth(b)).send({ quantidade: 0 }), 403);
    expectError(await api().patch(url()).set(auth(admin)).send({ quantidade: 1 }), 403);
  });

  it('U09: reserva inexistente dá 403', async () => {
    expectError(await api().put(`/api/v1/orders/${created.id + 999}`).set(auth(a)).send({ quantidade: 1 }), 403);
  });

  it('id mal formatado dá 400 e sem token dá 401', async () => {
    expectError(await api().put('/api/v1/orders/abc').set(auth(a)).send({ quantidade: 1 }), 400);
    expectError(await api().patch(url()).send({ quantidade: 1 }), 401);
  });
});

describe('DELETE /orders/{id}', () => {
  let created: Awaited<ReturnType<typeof reserveOk>>;
  const url = () => `/api/v1/orders/${created.id}`;

  beforeEach(async () => {
    created = await reserveOk(a, p, 2);
  });

  it('D01: cancela (204 sem corpo) e devolve o estoque na hora', async () => {
    const res = await api().delete(url()).set(auth(a));

    expect(res.status).toBe(204);
    expect(res.text).toBe('');
    expect(await stockOf(a, p)).toBe(10);
  });

  it('D02/D03: depois de cancelada, a reserva some (403 e fora da lista)', async () => {
    await api().delete(url()).set(auth(a));

    expectError(await api().delete(url()).set(auth(a)), 403);
    expectError(await api().get(url()).set(auth(a)), 403);
    expect((await api().get('/api/v1/orders').set(auth(a))).body).toEqual([]);
  });

  it('D04: outro usuário (ou o ADM) não cancela', async () => {
    expectError(await api().delete(url()).set(auth(b)), 403);
    expectError(await api().delete(url()).set(auth(admin)), 403);
    expect((await api().get(url()).set(auth(a))).status).toBe(200);
    expect(await stockOf(a, p)).toBe(8);
  });

  it('D05: id mal formatado dá 400 e sem token dá 401', async () => {
    expectError(await api().delete('/api/v1/orders/abc').set(auth(a)), 400);
    expectError(await api().delete(url()), 401);
  });

  it('o id de uma reserva cancelada não é reaproveitado', async () => {
    await api().delete(url()).set(auth(a));
    const next = await reserveOk(a, p, 1);
    expect(next.id).toBeGreaterThan(created.id);
  });
});

describe('CORS e métodos (M01 a M04)', () => {
  const CORS = {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'access-control-allow-headers': 'Content-Type, Authorization',
  };

  it('M01: OPTIONS responde 204 sem token e sem corpo', async () => {
    for (const path of ['/api/v1/orders', '/api/v1/orders/1']) {
      const res = await api().options(path);
      expect(res.status).toBe(204);
      expect(res.text).toBe('');
      expect(res.headers).toMatchObject(CORS);
    }
  });

  it('M02: os cabeçalhos CORS vão também nas respostas de erro', async () => {
    const order = await reserveOk(a, p, 1);
    const responses = [
      await api().post('/api/v1/orders').send({ produtoId: p, quantidade: 1 }),
      await api().get(`/api/v1/orders/${order.id}`).set(auth(b)),
      await api().post('/api/v1/orders').set(auth(a)).send({ produtoId: p, quantidade: 100 }),
    ];
    expect(responses.map((r) => r.status)).toEqual([401, 403, 409]);
    for (const res of responses) {
      expect(res.headers).toMatchObject(CORS);
      expect(res.headers['content-type']).toMatch(/application\/json/);
    }
  });

  it('M03: método não suportado dá 405 com ErroResponse', async () => {
    const order = await reserveOk(a, p, 1);
    const responses = [
      await api().delete('/api/v1/orders').set(auth(a)),
      await api().post(`/api/v1/orders/${order.id}`).set(auth(a)),
    ];
    for (const res of responses) {
      expectError(res, 405);
      expect(res.headers).toMatchObject(CORS);
    }
  });
});
