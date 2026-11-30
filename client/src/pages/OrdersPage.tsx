import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { ApiError } from '../api/client';
import { Alert } from '../components/Alert';
import { Countdown } from '../orders/Countdown';
import { secondsLeft, stamp, useNow, type TimedOrder } from '../orders/remaining-time';
import { useSession } from '../session/session-context';

/**
 * /reservas: GET /orders, só as reservas ativas do usuário logado.
 * Cada linha conta o próprio tempo; quando chega a zero, a reserva sai da
 * lista (o servidor já não a considera ativa).
 */
export function OrdersPage() {
  const { api } = useSession();
  // Aviso vindo de outra tela (ex.: "Reserva cancelada.").
  const notice = (useLocation().state as { message?: string } | null)?.message;
  const now = useNow();

  const [orders, setOrders] = useState<TimedOrder[]>();
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    let active = true;
    setLoading(true);
    setError(undefined);
    api
      .listOrders()
      .then((list) => active && setOrders(list.map(stamp)))
      .catch((err: unknown) => {
        // 401 já encerra a sessão (createApi).
        if (active && err instanceof ApiError && err.status !== 401) {
          setError(err.message);
        }
      })
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [api]);

  useEffect(load, [load]);

  const visible = orders?.filter((order) => secondsLeft(order, now) > 0);
  const expired = (orders?.length ?? 0) - (visible?.length ?? 0);

  return (
    <section className="card card-wide">
      <div className="card-header">
        <div>
          <h1>Minhas reservas</h1>
          <p className="muted">
            {visible
              ? `${visible.length} ativa${visible.length === 1 ? '' : 's'}`
              : 'Cada reserva segura o produto por 3 minutos'}
          </p>
        </div>
        <div className="actions">
          <button type="button" className="button-secondary" onClick={load} disabled={loading}>
            {loading ? 'Carregando…' : 'Atualizar'}
          </button>
          <Link to="/produtos" className="button-link button-primary">
            Reservar produto
          </Link>
        </div>
      </div>

      {notice && <Alert kind="success">{notice}</Alert>}
      {error && <Alert kind="error">{error}</Alert>}
      {expired > 0 && (
        <Alert kind="info">
          {expired === 1
            ? 'Uma reserva expirou e saiu da lista; as unidades voltaram ao estoque.'
            : `${expired} reservas expiraram e saíram da lista; as unidades voltaram ao estoque.`}
        </Alert>
      )}

      {visible && visible.length === 0 && (
        <p className="muted">
          Nenhuma reserva ativa. Abra um produto em <Link to="/produtos">Produtos</Link> para reservar.
        </p>
      )}

      {visible && visible.length > 0 && (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Reserva</th>
                <th scope="col">Produto</th>
                <th scope="col">Quantidade</th>
                <th scope="col">Tempo restante</th>
                <th scope="col">
                  <span className="sr-only">Ações</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {visible.map((order) => (
                <tr key={order.id}>
                  <td>#{order.id}</td>
                  <td>
                    <Link to={`/produtos/${order.produto.id}`}>{order.produto.nome}</Link>
                  </td>
                  <td className="stock">{order.quantidade.toLocaleString('pt-BR')} un.</td>
                  <td>
                    <Countdown seconds={secondsLeft(order, now)} />
                  </td>
                  <td>
                    <Link to={`/reservas/${order.id}`}>Gerenciar</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="footnote muted">
        O tempo é contado a partir do que o servidor informa, não do relógio deste computador.
      </p>
    </section>
  );
}
