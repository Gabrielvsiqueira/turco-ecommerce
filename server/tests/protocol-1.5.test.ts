import { describe, expect, it } from 'vitest';
import { prisma } from '../src/database/prisma.js';
import { DEFAULT_ADMIN, ensureDefaultAdmin } from '../src/services/default-admin.js';
import { api, auth, expectError, loginAdmin, newUser } from './helpers.js';

describe('ADM padrão (protocolo 1.5.0)', () => {
  it('é criado quando o e-mail não existe e loga com as credenciais fixas', async () => {
    expect(await ensureDefaultAdmin()).toBe(true);

    const res = await api()
      .post('/api/v1/sessions')
      .send({ email: DEFAULT_ADMIN.email, senha: DEFAULT_ADMIN.senha });
    expect(res.status).toBe(201);
    expect(res.body.usuario).toMatchObject({ nome: 'Admin', email: 'adm@teste.com', admin: true });
  });

  it('não altera nada se o e-mail já existe', async () => {
    await ensureDefaultAdmin();
    const admin = await loginAdmin();
    await api().patch(`/api/v1/users/${admin.userId}`).set(auth(admin)).send({ nome: 'Outro Nome' });

    expect(await ensureDefaultAdmin()).toBe(false);
    const user = await prisma.user.findUniqueOrThrow({ where: { email: DEFAULT_ADMIN.email } });
    expect(user.name).toBe('Outro Nome');
    expect(await prisma.user.count({ where: { isAdmin: true } })).toBe(1);
  });

  it('é recriado se tiver sido removido', async () => {
    const admin = await loginAdmin();
    expect((await api().delete(`/api/v1/users/${admin.userId}`).set(auth(admin))).status).toBe(204);

    expect(await ensureDefaultAdmin()).toBe(true);
  });

  it('cadastro com o e-mail padrão (em qualquer caixa) dá 409', async () => {
    await ensureDefaultAdmin();
    const res = await api()
      .post('/api/v1/users')
      .send({ nome: 'Intruso', email: 'ADM@teste.com', senha: 'senha123' });
    expectError(res, 409);
  });

  it('campo admin no cadastro é ignorado', async () => {
    const res = await api()
      .post('/api/v1/users')
      .send({ nome: 'Fulano', email: 'fulano@teste.com', senha: 'senha123', admin: true });
    expect(res.status).toBe(201);
    expect(res.body.admin).toBe(false);
  });
});

describe('Location nas criações (regra 17)', () => {
  it('POST /users, /sessions e /products levam o caminho do recurso criado', async () => {
    const user = await api()
      .post('/api/v1/users')
      .send({ nome: 'Fulano', email: 'fulano@teste.com', senha: 'senha123' });
    expect(user.headers.location).toBe(`/api/v1/users/${user.body.id}`);

    const session = await api()
      .post('/api/v1/sessions')
      .send({ email: 'fulano@teste.com', senha: 'senha123' });
    expect(session.headers.location).toBe(`/api/v1/sessions/${session.body.id}`);

    const admin = await loginAdmin();
    const product = await api()
      .post('/api/v1/products')
      .set(auth(admin))
      .send({ nome: 'Produto', descricao: '', quantidade: 1 });
    expect(product.headers.location).toBe(`/api/v1/products/${product.body.id}`);
  });
});

describe('DELETE /sessions/{id} (regra 10, 1.5.0)', () => {
  it('G01: sessão inexistente dá 403 para usuário comum e para o ADM, nunca 404', async () => {
    const a = await newUser('A');
    const admin = await loginAdmin();

    expectError(await api().delete('/api/v1/sessions/nao-existe').set(auth(a)), 403);
    expectError(await api().delete('/api/v1/sessions/nao-existe').set(auth(admin)), 403);
  });

  it('sessão de outro usuário dá 403, mesmo para o ADM', async () => {
    const a = await newUser('A');
    const admin = await loginAdmin();

    expectError(await api().delete(`/api/v1/sessions/${a.sessionId}`).set(auth(admin)), 403);
  });

  it('a própria sessão: 204 e o token deixa de valer', async () => {
    const a = await newUser('A');

    expect((await api().delete(`/api/v1/sessions/${a.sessionId}`).set(auth(a))).status).toBe(204);
    expectError(await api().get('/api/v1/orders').set(auth(a)), 401);
  });
});
