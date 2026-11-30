import { beforeEach, describe, expect, it } from 'vitest';
import {
  api,
  auth,
  expectError,
  loginAdmin,
  newProduct,
  newUser,
  reserve,
  reserveOk,
  setStock,
  stockOf,
  type Login,
} from './helpers.js';

const INSTANTE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;

describe('POST /orders', () => {
  let admin: Login;
  let a: Login;
  let p: number;

  beforeEach(async () => {
    admin = await loginAdmin();
    a = await newUser('A');
    p = await newProduct(admin, 10);
  });

  it('C01/C02: cria a reserva (201 + Location) e desconta o estoque na hora', async () => {
    const res = await reserve(a, p, 2);

    expect(res.status).toBe(201);
    expect(res.headers.location).toBe(`/api/v1/orders/${res.body.id}`);
    expect(res.body).toMatchObject({
      produto: { id: p, nome: 'Produto P', descricao: 'Produto de teste' },
      quantidade: 2,
    });
    expect(res.body.produto).not.toHaveProperty('quantidade');
    expect(res.body.criadaEm).toMatch(INSTANTE);
    expect(res.body.expiraEm).toMatch(INSTANTE);
    expect(Date.parse(res.body.expiraEm) - Date.parse(res.body.criadaEm)).toBe(180_000);
    expect([179, 180]).toContain(res.body.tempoRestanteSegundos);

    expect(await stockOf(a, p)).toBe(8);
  });

  it('C03: o ADM também reserva', async () => {
    expect((await reserve(admin, p, 1)).status).toBe(201);
  });

  it('C04: reservar exatamente o estoque deixa 0', async () => {
    await setStock(admin, p, 5);
    expect((await reserve(a, p, 5)).status).toBe(201);
    expect(await stockOf(a, p)).toBe(0);
  });

  it('C05/C06: estoque insuficiente (inclusive 0) dá 409 e nada é reservado', async () => {
    await setStock(admin, p, 3);
    expectError(await reserve(a, p, 4), 409);
    expect(await stockOf(a, p)).toBe(3);

    await setStock(admin, p, 0);
    expectError(await reserve(a, p, 1), 409);
  });

  it('C07: produto inexistente dá 404', async () => {
    expectError(await reserve(a, p + 999, 1), 404);
  });

  it('C08: produtoId inválido ou ausente dá 400', async () => {
    for (const produtoId of [0, -1, 1.5, String(p), null, true]) {
      expectError(await reserve(a, produtoId as number, 1), 400);
    }
    expectError(await api().post('/api/v1/orders').set(auth(a)).send({ quantidade: 1 }), 400);
  });

  it('C09: quantidade inválida ou ausente dá 400', async () => {
    for (const quantidade of [0, -1, 1.5, '2', null, 1_000_001]) {
      expectError(await reserve(a, p, quantidade as number), 400);
    }
    expectError(await api().post('/api/v1/orders').set(auth(a)).send({ produtoId: p }), 400);
    expect(await stockOf(a, p)).toBe(10);
  });

  it('C10: JSON mal formado, vazio ou que não é objeto dá 400', async () => {
    for (const body of ['{"produtoId": 1,', '', '[]', '"texto"']) {
      const res = await api()
        .post('/api/v1/orders')
        .set(auth(a))
        .set('Content-Type', 'application/json')
        .send(body);
      expectError(res, 400);
    }
  });

  it('C11: sem token ou com token inventado dá 401', async () => {
    expectError(await api().post('/api/v1/orders').send({ produtoId: p, quantidade: 1 }), 401);
    expectError(
      await api()
        .post('/api/v1/orders')
        .set('Authorization', 'Bearer inventado')
        .send({ produtoId: p, quantidade: 1 }),
      401,
    );
  });

  it('C11b: 401 vem antes do corpo inválido', async () => {
    expectError(await api().post('/api/v1/orders').send({ produtoId: 'x' }), 401);
  });

  it('C12: corpo é validado antes da existência do produto (400, não 404)', async () => {
    expectError(await reserve(a, p + 999, 0), 400);
  });

  it('C13: campo desconhecido é ignorado', async () => {
    const res = await api()
      .post('/api/v1/orders')
      .set(auth(a))
      .send({ produtoId: p, quantidade: 1, observacao: 'teste' });
    expect(res.status).toBe(201);
    expect(res.body).not.toHaveProperty('observacao');
  });

  it('C14: cada POST cria uma reserva nova, mesmo para o mesmo produto', async () => {
    const first = await reserveOk(a, p, 1);
    const second = await reserveOk(a, p, 1);
    expect(second.id).not.toBe(first.id);
    expect(await stockOf(a, p)).toBe(8);
  });

  it('aceita o corpo sem Content-Type (regra 2)', async () => {
    const res = await api()
      .post('/api/v1/orders')
      .set(auth(a))
      .set('Content-Type', 'text/plain')
      .send(JSON.stringify({ produtoId: p, quantidade: 1 }));
    expect(res.status).toBe(201);
  });
});
