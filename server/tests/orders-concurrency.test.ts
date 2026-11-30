import { beforeEach, describe, expect, it } from 'vitest';
import { api, auth, loginAdmin, newProduct, newUser, reserve, reserveOk, setStock, stockOf, type Login } from './helpers.js';

/**
 * Atomicidade (regra 19, casos K01 a K04): requisições disparadas ao mesmo
 * tempo. Cada caso roda algumas vezes, porque um servidor sem atomicidade
 * pode passar por sorte numa execução e falhar na seguinte.
 */
const ROUNDS = 3;

const count = (statuses: number[], status: number) => statuses.filter((s) => s === status).length;

describe('Concorrência', () => {
  let admin: Login;
  let a: Login;
  let p: number;

  beforeEach(async () => {
    admin = await loginAdmin();
    a = await newUser('A');
    p = await newProduct(admin, 10);
  });

  async function clearOrders() {
    const list = await api().get('/api/v1/orders').set(auth(a));
    for (const order of list.body as { id: number }[]) {
      await api().delete(`/api/v1/orders/${order.id}`).set(auth(a));
    }
  }

  it('K01: estoque 1 e 20 pedidos simultâneos -> exatamente um 201', async () => {
    for (let round = 0; round < ROUNDS; round++) {
      await clearOrders();
      await setStock(admin, p, 1);

      const responses = await Promise.all(Array.from({ length: 20 }, () => reserve(a, p, 1)));
      const statuses = responses.map((r) => r.status);

      expect(count(statuses, 201)).toBe(1);
      expect(count(statuses, 409)).toBe(19);
      expect(await stockOf(a, p)).toBe(0);
    }
  });

  it('K02: estoque 10 e 30 pedidos simultâneos -> exatamente dez 201', async () => {
    for (let round = 0; round < ROUNDS; round++) {
      await clearOrders();
      await setStock(admin, p, 10);

      const responses = await Promise.all(Array.from({ length: 30 }, () => reserve(a, p, 1)));
      const statuses = responses.map((r) => r.status);

      expect(count(statuses, 201)).toBe(10);
      expect(count(statuses, 409)).toBe(20);
      expect(await stockOf(a, p)).toBe(0);
    }
  });

  it('K03: 5 cancelamentos simultâneos -> um 204, quatro 403, estoque devolvido uma vez', async () => {
    for (let round = 0; round < ROUNDS; round++) {
      await clearOrders();
      await setStock(admin, p, 10);
      const order = await reserveOk(a, p, 2);

      const responses = await Promise.all(
        Array.from({ length: 5 }, () => api().delete(`/api/v1/orders/${order.id}`).set(auth(a))),
      );
      const statuses = responses.map((r) => r.status);

      expect(count(statuses, 204)).toBe(1);
      expect(count(statuses, 403)).toBe(4);
      expect(await stockOf(a, p)).toBe(10);
    }
  });

  it('K04: criações, aumentos e cancelamentos misturados mantêm estoque + reservado = 10', async () => {
    await setStock(admin, p, 10);
    const seeds = await Promise.all([reserveOk(a, p, 2), reserveOk(a, p, 1)]);
    const readings: number[] = [];

    await Promise.all([
      ...[3, 1, 2, 4, 1, 2].map((q) => reserve(a, p, q)),
      ...seeds.map((o) => api().delete(`/api/v1/orders/${o.id}`).set(auth(a))),
      api().patch(`/api/v1/orders/${seeds[0]!.id}`).set(auth(a)).send({ quantidade: 5 }),
      ...Array.from({ length: 5 }, async () => readings.push(await stockOf(a, p))),
    ]);

    const active = (await api().get('/api/v1/orders').set(auth(a))).body as { quantidade: number }[];
    const reserved = active.reduce((sum, o) => sum + o.quantidade, 0);
    expect((await stockOf(a, p)) + reserved).toBe(10);
    expect(readings.every((r) => r >= 0)).toBe(true);
  });

  it('pedidos simultâneos de produtos diferentes não interferem', async () => {
    const q = await newProduct(admin, 1, 'Produto Q');
    await setStock(admin, p, 1);

    const responses = await Promise.all([
      ...Array.from({ length: 5 }, () => reserve(a, p, 1)),
      ...Array.from({ length: 5 }, () => reserve(a, q, 1)),
    ]);

    expect(count(responses.map((r) => r.status), 201)).toBe(2);
    expect(await stockOf(a, p)).toBe(0);
    expect(await stockOf(a, q)).toBe(0);
  });
});
