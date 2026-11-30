/**
 * Fila por produto: operações que leem e alteram o estoque de um mesmo
 * produto rodam uma de cada vez (regra 19, atomicidade).
 *
 * Por que uma fila em memória e não uma transação do banco:
 * no SQLite, duas transações que primeiro leem e depois escrevem disputam o
 * mesmo bloqueio e uma delas falha com "database is locked" (viraria 500).
 * Com a fila, "conferir o estoque e reservar" nunca intercala com outra
 * operação do mesmo produto, e cada operação termina com uma única escrita,
 * então quem só lê (GET /products) sempre vê um estado consistente.
 *
 * Funciona porque o servidor é um processo só. Com várias instâncias, a
 * trava teria de ir para o banco.
 *
 * Produtos diferentes não esperam um pelo outro (regra 23f).
 */
const queues = new Map<number, Promise<void>>();

export async function withProductLock<T>(productId: number, task: () => Promise<T>): Promise<T> {
  const previous = queues.get(productId) ?? Promise.resolve();

  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  const tail = previous.then(() => current);
  queues.set(productId, tail);

  await previous;
  try {
    return await task();
  } finally {
    release();
    // Último da fila: libera a memória.
    if (queues.get(productId) === tail) {
      queues.delete(productId);
    }
  }
}
