import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { ApiError } from '../api/client';
import { Alert } from '../components/Alert';
import { Field } from '../components/Field';
import { Countdown } from '../orders/Countdown';
import { secondsLeft, stamp, useNow, type TimedOrder } from '../orders/remaining-time';
import { useSession } from '../session/session-context';
import { parseQuantidadeReserva, QUANTIDADE_MAXIMA } from '../validation';

type Feedback = { kind: 'error' | 'success' | 'info'; message: string };

/**
 * /reservas/:id: GET /orders/{id}, com contagem regressiva, alteração da
 * quantidade (PUT) e cancelamento (DELETE).
 *
 * Pelo protocolo, 403 aqui quer dizer que a reserva deixou de existir para
 * este usuário (expirou, foi cancelada, é de outro ou nunca existiu).
 */
export function OrderPage() {
  const { id } = useParams();
  const orderId = Number(id);

  if (!/^\d+$/.test(id ?? '') || !Number.isSafeInteger(orderId)) {
    return <Gone message="O endereço não tem um número de reserva válido." />;
  }
  // key: trocar de reserva na URL recria a tela do zero.
  return <OrderDetails key={orderId} orderId={orderId} />;
}

function OrderDetails({ orderId }: { orderId: number }) {
  const { api } = useSession();
  const navigate = useNavigate();
  // Aviso vindo da tela do produto ("Reserva criada.").
  const notice = (useLocation().state as { message?: string } | null)?.message;
  const now = useNow();

  const [order, setOrder] = useState<TimedOrder>();
  const [gone, setGone] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | undefined>(
    notice ? { kind: 'success', message: notice } : undefined,
  );
  const [busy, setBusy] = useState(false);
  const [quantidade, setQuantidade] = useState('');
  const [fieldError, setFieldError] = useState<string>();

  /** Erro comum às três chamadas: 403 = a reserva não existe mais. */
  function handleError(error: unknown) {
    if (!(error instanceof ApiError) || error.status === 401) {
      return; // 401 já encerra a sessão (createApi).
    }
    if (error.status === 403) {
      setGone(true);
      return;
    }
    setFeedback({ kind: 'error', message: error.message });
  }

  function show(fresh: TimedOrder) {
    setOrder(fresh);
    setQuantidade(String(fresh.quantidade));
  }

  useEffect(() => {
    let active = true;
    api
      .getOrder(orderId)
      .then((fresh) => active && show(stamp(fresh)))
      .catch((error: unknown) => active && handleError(error));
    return () => {
      active = false;
    };
    // Recarrega só ao trocar de reserva ou de servidor.
  }, [api, orderId]);

  if (gone) {
    return (
      <Gone message="Esta reserva não existe mais: ela expirou, foi cancelada ou não pertence a você." />
    );
  }

  const remaining = order ? secondsLeft(order, now) : undefined;
  const expired = remaining === 0;

  async function handleUpdate(event: FormEvent) {
    event.preventDefault();
    if (!order) return;
    setFeedback(undefined);

    const parsed = parseQuantidadeReserva(quantidade);
    if ('error' in parsed) {
      setFieldError(parsed.error);
      return;
    }
    setFieldError(undefined);
    if (parsed.value === order.quantidade) {
      setFeedback({ kind: 'info', message: 'A quantidade é a mesma da reserva.' });
      return;
    }

    setBusy(true);
    try {
      // O prazo não é renovado: o servidor devolve o tempo restante atualizado.
      show(stamp(await api.updateOrder(order.id, { quantidade: parsed.value })));
      setFeedback({ kind: 'success', message: 'Quantidade atualizada. O prazo continua o mesmo.' });
    } catch (error) {
      // 409: faltou estoque para o aumento; a reserva continua como estava.
      handleError(error);
    } finally {
      setBusy(false);
    }
  }

  async function handleCancel() {
    if (!order) return;
    // O protocolo deixa a confirmação por conta do cliente.
    if (!window.confirm(`Cancelar a reserva de ${order.quantidade} × "${order.produto.nome}"?`)) {
      return;
    }
    setBusy(true);
    setFeedback(undefined);
    try {
      await api.cancelOrder(order.id);
      navigate('/reservas', { state: { message: `Reserva #${order.id} cancelada.` } });
    } catch (error) {
      handleError(error);
      setBusy(false);
    }
  }

  return (
    <section className="card">
      <BackLink />

      <div className="card-header">
        <div>
          <h1>{order ? `Reserva #${order.id}` : 'Carregando…'}</h1>
          {order && (
            <p className="muted">
              <Link to={`/produtos/${order.produto.id}`}>{order.produto.nome}</Link>
            </p>
          )}
        </div>
      </div>

      {feedback && <Alert kind={feedback.kind}>{feedback.message}</Alert>}

      {order && remaining !== undefined && (
        <>
          <h2>Tempo restante</h2>
          <p>
            <Countdown seconds={remaining} big />
          </p>
          {expired ? (
            <Alert kind="info">
              Esta reserva expirou e as unidades voltaram ao estoque. Para garantir o produto, faça uma
              nova reserva.
            </Alert>
          ) : (
            <p className="muted">
              Criada às {time(order.criadaEm)}, expira às {time(order.expiraEm)}. Alterar a quantidade não
              renova o prazo.
            </p>
          )}

          <h2>Quantidade reservada</h2>
          <form onSubmit={handleUpdate} noValidate>
            <fieldset disabled={busy || expired}>
              <Field
                label="Unidades"
                type="number"
                inputMode="numeric"
                min={1}
                max={QUANTIDADE_MAXIMA}
                step={1}
                value={quantidade}
                onChange={(event) => setQuantidade(event.target.value)}
                error={fieldError}
                hint="Aumentar depende do estoque disponível; diminuir devolve as unidades."
              />
              <button type="submit" className="button-primary">
                {busy ? 'Salvando…' : 'Alterar quantidade'}
              </button>
            </fieldset>
          </form>

          <div className="danger-zone">
            <h2>Cancelar reserva</h2>
            <p className="muted">As unidades voltam ao estoque na hora.</p>
            <button type="button" className="button-danger" onClick={handleCancel} disabled={busy || expired}>
              Cancelar reserva
            </button>
          </div>
        </>
      )}
    </section>
  );
}

/** Mostra o instante informado pelo servidor no fuso deste computador (só exibição). */
function time(instant: string): string {
  return new Date(instant).toLocaleTimeString('pt-BR');
}

function BackLink() {
  return (
    <p className="back">
      <Link to="/reservas">← Minhas reservas</Link>
    </p>
  );
}

function Gone({ message }: { message: string }) {
  return (
    <section className="card">
      <BackLink />
      <h1>Reserva indisponível</h1>
      <p className="muted">{message}</p>
    </section>
  );
}
