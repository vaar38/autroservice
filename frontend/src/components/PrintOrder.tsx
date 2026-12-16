import { date, money, statuses, estimateStatuses } from '../format';
import type { Order } from '../types';

export function PrintOrder({ order }: { order: Order }) {
  const estimate =
    [...order.estimates].reverse().find((e) => e.status === 'approved') ||
    order.estimates.filter((e) => e.status !== 'draft').at(-1);
  return (
    <section className="print-sheet">
      <header>
        <h1>Автосервис</h1>
        <p>
          Заказ-наряд №{String(order.id).padStart(4, '0')} от {date(order.created_at)}
        </p>
      </header>
      <dl>
        <div>
          <dt>Клиент:</dt>
          <dd>
            {order.customer.full_name} · {order.customer.phone || order.customer.email}
          </dd>
        </div>
        <div>
          <dt>Автомобиль:</dt>
          <dd>
            {order.vehicle.brand} {order.vehicle.model}, {order.vehicle.registration_number},{' '}
            {order.vehicle.release_year} г.
          </dd>
        </div>
        <div>
          <dt>VIN / пробег:</dt>
          <dd>
            {order.vehicle.vin || 'Не указан'} / {order.mileage_at_intake ?? order.vehicle.mileage}{' '}
            км
          </dd>
        </div>
        <div>
          <dt>Статус:</dt>
          <dd>{statuses[order.status]}</dd>
        </div>
        <div>
          <dt>Обращение:</dt>
          <dd>{order.complaint}</dd>
        </div>
        <div>
          <dt>Диагностика:</dt>
          <dd>{order.diagnosis || 'Не выполнена'}</dd>
        </div>
      </dl>
      {estimate && (
        <>
          <h2>
            Смета · версия {estimate.revision} · {estimateStatuses[estimate.status]}
          </h2>
          <table>
            <thead>
              <tr>
                <th>Работа / запчасть</th>
                <th>Кол-во</th>
                <th>Цена</th>
                <th>Сумма</th>
              </tr>
            </thead>
            <tbody>
              {[...estimate.services, ...estimate.parts].map((r, i) => (
                <tr key={i}>
                  <td>{r.name_snapshot}</td>
                  <td>{r.quantity}</td>
                  <td>{money(r.unit_price)}</td>
                  <td>{money(Number(r.unit_price) * r.quantity)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <h2 className="print-total">Итого: {money(estimate.total_amount)}</h2>
        </>
      )}
      {order.payment && (
        <p>
          Оплата: {money(order.payment.amount)} ·{' '}
          {order.payment.method === 'cash' ? 'Наличные' : 'Карта'} ·{' '}
          {date(order.payment.paid_at, true)}
        </p>
      )}
      <p>Приёмщик: {order.advisor?.full_name || 'Не назначен'}</p>
      <p>Механик: {order.mechanic?.full_name || 'Не назначен'}</p>
      <div className="signatures">
        <span>Клиент ____________________</span>
        <span>Автосервис ____________________</span>
      </div>
    </section>
  );
}
