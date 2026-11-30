import request from 'supertest';
import { expect } from 'vitest';
import { app } from '../src/app.js';
import { DEFAULT_ADMIN, ensureDefaultAdmin } from '../src/services/default-admin.js';

export const api = () => request(app);

export type Login = { token: string; sessionId: string; userId: number };

export const auth = (login: Login) => ({ Authorization: `Bearer ${login.token}` });

export async function login(email: string, senha: string): Promise<Login> {
  const res = await api().post('/api/v1/sessions').send({ email, senha });
  expect(res.status).toBe(201);
  return { token: res.body.token, sessionId: res.body.id, userId: res.body.usuario.id };
}

/** Login do ADM padrão (criado como na inicialização do servidor). */
export async function loginAdmin(): Promise<Login> {
  await ensureDefaultAdmin();
  return login(DEFAULT_ADMIN.email, DEFAULT_ADMIN.senha);
}

/** Cadastra um usuário comum e faz login. */
export async function newUser(name: string): Promise<Login> {
  const email = `${name.toLowerCase()}@teste.com`;
  const res = await api().post('/api/v1/users').send({ nome: `Usuario ${name}`, email, senha: 'senha123' });
  expect(res.status).toBe(201);
  return login(email, 'senha123');
}

export async function newProduct(admin: Login, quantidade = 10, nome = 'Produto P'): Promise<number> {
  const res = await api()
    .post('/api/v1/products')
    .set(auth(admin))
    .send({ nome, descricao: 'Produto de teste', quantidade });
  expect(res.status).toBe(201);
  return res.body.id;
}

/** Estoque disponível do produto, como qualquer cliente vê (regra 19). */
export async function stockOf(who: Login, productId: number): Promise<number> {
  const res = await api().get(`/api/v1/products/${productId}`).set(auth(who));
  expect(res.status).toBe(200);
  return res.body.quantidade;
}

export async function setStock(admin: Login, productId: number, quantidade: number): Promise<void> {
  const res = await api().patch(`/api/v1/products/${productId}`).set(auth(admin)).send({ quantidade });
  expect(res.status).toBe(200);
}

export async function reserve(who: Login, produtoId: number, quantidade: number) {
  return api().post('/api/v1/orders').set(auth(who)).send({ produtoId, quantidade });
}

/** Cria a reserva e devolve o corpo (falha o teste se não for 201). */
export async function reserveOk(who: Login, produtoId: number, quantidade: number) {
  const res = await reserve(who, produtoId, quantidade);
  expect(res.status).toBe(201);
  return res.body as {
    id: number;
    produto: { id: number; nome: string; descricao: string };
    quantidade: number;
    criadaEm: string;
    expiraEm: string;
    tempoRestanteSegundos: number;
  };
}

/** Regra 6: todo erro é {"mensagem": "texto"}. */
export function expectError(res: request.Response, status: number): void {
  expect(res.status).toBe(status);
  expect(typeof res.body.mensagem).toBe('string');
  expect(res.body.mensagem.length).toBeGreaterThan(0);
}
