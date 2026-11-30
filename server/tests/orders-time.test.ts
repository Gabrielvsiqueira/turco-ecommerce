import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clock } from '../src/services/reservation-time.js';
import { api, auth, expectError, loginAdmin, newProduct, newUser, reserveOk, stockOf, type Login } from './helpers.js';

/**
 * Expiração (X01 a X03) sem esperar 3 minutos: o relógio do servidor
 * (clock.now) é trocado por um instante fixo em cada passo.
 */
const at = (iso: string) => vi.spyOn(clock, 'now').mockReturnValue(new Date(iso));

describe('Prazo de 180 segundos (regra 20)', () => {
  let a: Login;
  let p: number;

  beforeEach(async () => {
    const admin = await loginAdmin();
    a = await newUser('A');
    p = await newProduct(admin, 10);
  });

  it('criadaEm é truncado para o segundo e expiraEm = criadaEm + 180 s', async () => {
    at('2026-11-25T18:30:00.900Z');
    const order = await reserveOk(a, p, 2);

    expect(order.criadaEm).toBe('2026-11-25T18:30:00Z');
    expect(order.expiraEm).toBe('2026-11-25T18:33:00Z');
    // 179,1 s até expirar, arredondado para cima.
    expect(order.tempoRestanteSegundos).toBe(180);
  });

  it('tempoRestanteSegundos é arredondado para cima no instante de cada resposta', async () => {
    at('2026-11-25T18:30:00.000Z');
    const order = await reserveOk(a, p, 2);
    expect(order.tempoRestanteSegundos).toBe(180);

    at('2026-11-25T18:31:29.500Z');
    expect((await api().get(`/api/v1/orders/${order.id}`).set(auth(a))).body.tempoRestanteSegundos).toBe(91);

    at('2026-11-25T18:32:59.999Z');
    const last = await api().get(`/api/v1/orders/${order.id}`).set(auth(a));
    expect(last.status).toBe(200);
    expect(last.body.tempoRestanteSegundos).toBe(1);
  });

  it('X01 a X03: em expiraEm a reserva deixa de existir e o estoque volta', async () => {
    at('2026-11-25T18:30:00.000Z');
    const order = await reserveOk(a, p, 2);
    const url = `/api/v1/orders/${order.id}`;

    at('2026-11-25T18:32:59.000Z');
    expect((await api().get(url).set(auth(a))).status).toBe(200);
    expect((await api().get('/api/v1/orders').set(auth(a))).body).toHaveLength(1);
    expect(await stockOf(a, p)).toBe(8);

    at('2026-11-25T18:33:00.000Z');
    expectError(await api().get(url).set(auth(a)), 403);
    expectError(await api().put(url).set(auth(a)).send({ quantidade: 1 }), 403);
    expectError(await api().delete(url).set(auth(a)), 403);
    expect((await api().get('/api/v1/orders').set(auth(a))).body).toEqual([]);
    expect(await stockOf(a, p)).toBe(10);
  });

  it('U10: atualizar a quantidade não renova o prazo', async () => {
    at('2026-11-25T18:30:00.000Z');
    const order = await reserveOk(a, p, 2);

    at('2026-11-25T18:32:00.000Z');
    const res = await api().patch(`/api/v1/orders/${order.id}`).set(auth(a)).send({ quantidade: 3 });
    expect(res.body).toMatchObject({ criadaEm: order.criadaEm, expiraEm: order.expiraEm, tempoRestanteSegundos: 60 });
  });

  it('o estoque de reserva expirada pode ser reservado de novo', async () => {
    at('2026-11-25T18:30:00.000Z');
    await reserveOk(a, p, 10);
    expect((await api().post('/api/v1/orders').set(auth(a)).send({ produtoId: p, quantidade: 1 })).status).toBe(409);

    at('2026-11-25T18:33:00.000Z');
    expect((await api().post('/api/v1/orders').set(auth(a)).send({ produtoId: p, quantidade: 10 })).status).toBe(201);
  });
});
