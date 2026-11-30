import { beforeEach, describe, expect, it } from 'vitest';
import {
  api,
  auth,
  expectError,
  login,
  loginAdmin,
  newProduct,
  newUser,
  reserve,
  reserveOk,
  stockOf,
  type Login,
} from './helpers.js';

describe('Efeitos cruzados (regras 19 e 23)', () => {
  let admin: Login;
  let a: Login;
  let p: number;

  beforeEach(async () => {
    admin = await loginAdmin();
    a = await newUser('A');
    p = await newProduct(admin, 10);
  });

  it('E01: remover o usuário cancela as reservas e devolve o estoque antes do 204', async () => {
    await reserveOk(a, p, 3);
    expect(await stockOf(admin, p)).toBe(7);

    expect((await api().delete(`/api/v1/users/${a.userId}`).set(auth(admin))).status).toBe(204);
    expect(await stockOf(admin, p)).toBe(10);
    expectError(await api().get('/api/v1/orders').set(auth(a)), 401);
  });

  it('E02/E06: remover o produto cancela as reservas (204); depois o produto dá 404', async () => {
    const q = await newProduct(admin, 5, 'Produto Q');
    const order = await reserveOk(a, q, 2);

    expect((await api().delete(`/api/v1/products/${q}`).set(auth(admin))).status).toBe(204);
    expectError(await api().get(`/api/v1/orders/${order.id}`).set(auth(a)), 403);
    expect((await api().get('/api/v1/orders').set(auth(a))).body).toEqual([]);
    expectError(await reserve(a, q, 1), 404);
  });

  it('E03/E05: a reserva é do usuário, não da sessão', async () => {
    const order = await reserveOk(a, p, 1);
    const second = await login('a@teste.com', 'senha123');

    const list1 = await api().get('/api/v1/orders').set(auth(a));
    const list2 = await api().get('/api/v1/orders').set(auth(second));
    expect(list2.body).toEqual(list1.body);

    expect((await api().delete(`/api/v1/sessions/${a.sessionId}`).set(auth(a))).status).toBe(204);
    const again = await login('a@teste.com', 'senha123');
    const list = await api().get('/api/v1/orders').set(auth(again));
    expect(list.body.map((o: { id: number }) => o.id)).toEqual([order.id]);
  });

  it('E04/E07: o ADM define o disponível sem mexer nas reservas', async () => {
    const order = await reserveOk(a, p, 2);
    expect(await stockOf(admin, p)).toBe(8);

    const put = await api()
      .put(`/api/v1/products/${p}`)
      .set(auth(admin))
      .send({ nome: 'Produto P', descricao: 'Produto de teste', quantidade: 50 });
    expect(put.body.quantidade).toBe(50);
    expect(await stockOf(admin, p)).toBe(50);
    expect((await api().get(`/api/v1/orders/${order.id}`).set(auth(a))).body.quantidade).toBe(2);

    await api().delete(`/api/v1/orders/${order.id}`).set(auth(a));
    expect(await stockOf(admin, p)).toBe(52);
  });

  it('PATCH do produto sem quantidade não mexe no estoque disponível', async () => {
    await reserveOk(a, p, 4);
    const res = await api().patch(`/api/v1/products/${p}`).set(auth(admin)).send({ descricao: 'Nova' });
    expect(res.body.quantidade).toBe(6);
  });

  it('G02: GET /products devolve o disponível, sem campos de reserva', async () => {
    const q = await newProduct(admin, 3, 'Produto Q');
    await reserveOk(a, p, 4);

    const res = await api().get('/api/v1/products').set(auth(a));
    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      { id: p, nome: 'Produto P', descricao: 'Produto de teste', quantidade: 6 },
      { id: q, nome: 'Produto Q', descricao: 'Produto de teste', quantidade: 3 },
    ]);
  });

  it('G01: o CRUD de produto do ADM continua igual (201, 200, 200, 200, 204)', async () => {
    const created = await api()
      .post('/api/v1/products')
      .set(auth(admin))
      .send({ nome: 'Novo', descricao: '', quantidade: 1 });
    const id = created.body.id;

    const statuses = [
      created.status,
      (await api().get(`/api/v1/products/${id}`).set(auth(admin))).status,
      (await api().put(`/api/v1/products/${id}`).set(auth(admin)).send({ nome: 'Novo', descricao: 'x', quantidade: 2 })).status,
      (await api().patch(`/api/v1/products/${id}`).set(auth(admin)).send({ quantidade: 3 })).status,
      (await api().delete(`/api/v1/products/${id}`).set(auth(admin))).status,
    ];
    expect(statuses).toEqual([201, 200, 200, 200, 204]);
    expect((await api().get('/api/v1/users').set(auth(a))).status).toBe(403);
  });
});
