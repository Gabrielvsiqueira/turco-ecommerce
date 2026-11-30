import { z } from 'zod';

/**
 * Schemas compartilhados do YAML (components/schemas: Email, Senha, Nome,
 * NomeProduto, Descricao, Quantidade e QuantidadeReserva, mais o produtoId
 * de OrderRequest).
 *
 * Ficam num lugar só porque são reaproveitados em várias rotas
 * (login, cadastro, PUT, PATCH). Se o protocolo mudar, muda aqui.
 */

/**
 * Regra 13: o campo precisa ser string JSON. Número, booleano e null dão 400,
 * e nada é convertido.
 */
function texto(campo: string) {
  return z.string({
    error: (issue) =>
      issue.input === undefined
        ? `O campo ${campo} é obrigatório.`
        : `O campo ${campo} deve ser um texto.`,
  });
}

/** Email: 5 a 30 caracteres, com "@" e domínio. */
export const email = texto('email')
  .min(5, 'O campo email deve ter no mínimo 5 caracteres.')
  .max(30, 'O campo email deve ter no máximo 30 caracteres.')
  .regex(/^[^@\s]+@[^@\s]+\.[^@\s]+$/, 'O campo email está em um formato inválido.');

/** Senha: 6 a 20 caracteres, só letras e números. Sem trim (regra 13). */
export const senha = texto('senha')
  .min(6, 'O campo senha deve ter no mínimo 6 caracteres.')
  .max(20, 'O campo senha deve ter no máximo 20 caracteres.')
  .regex(/^[a-zA-Z0-9]+$/, 'O campo senha deve conter apenas letras e números.');

/** Nome: trim antes de validar e salvar (regra 9), depois 3 a 50 caracteres. */
export const nome = texto('nome')
  .trim()
  .min(3, 'O campo nome deve ter no mínimo 3 caracteres.')
  .max(50, 'O campo nome deve ter no máximo 50 caracteres.');

/** NomeProduto: trim antes de validar e salvar (regra 9), depois 2 a 100 caracteres. */
export const nomeProduto = texto('nome')
  .trim()
  .min(2, 'O campo nome deve ter no mínimo 2 caracteres.')
  .max(100, 'O campo nome deve ter no máximo 100 caracteres.');

/** Descricao: trim (regra 9), até 500 caracteres. Pode ser "", mas o campo precisa vir. */
export const descricao = texto('descricao')
  .trim()
  .max(500, 'O campo descricao deve ter no máximo 500 caracteres.');

/**
 * Regra 13: o campo precisa ser número inteiro JSON. Texto ("10"), decimal
 * (1.5), booleano e null dão 400, e nada é convertido.
 */
function inteiro(campo: string) {
  return z
    .number({
      error: (issue) =>
        issue.input === undefined
          ? `O campo ${campo} é obrigatório.`
          : `O campo ${campo} deve ser um número inteiro.`,
    })
    .int(`O campo ${campo} deve ser um número inteiro.`);
}

/** Quantidade (estoque do produto): inteiro entre 0 e 1.000.000. */
export const quantidade = inteiro('quantidade')
  .min(0, 'O campo quantidade não pode ser negativo.')
  .max(1_000_000, 'O campo quantidade deve ser no máximo 1000000.');

/**
 * QuantidadeReserva (unidades de uma reserva): inteiro entre 1 e 1.000.000.
 * Zero dá 400: para desistir da reserva, o cliente usa DELETE /orders/{id}.
 */
export const quantidadeReserva = inteiro('quantidade')
  .min(1, 'O campo quantidade deve ser no mínimo 1.')
  .max(1_000_000, 'O campo quantidade deve ser no máximo 1000000.');

/** produtoId de OrderRequest: inteiro maior ou igual a 1. */
export const produtoId = inteiro('produtoId').min(1, 'O campo produtoId deve ser maior ou igual a 1.');
