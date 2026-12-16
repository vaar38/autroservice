import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpRight,
  CarFront,
  CheckCheck,
  ClipboardList,
  Clock3,
  Plus,
  Wrench,
} from 'lucide-react';
import { useAuth } from '../auth';
import { useResource } from '../hooks';
import { closed, date, number, roles } from '../format';
import { Badge, Empty, Loading, PageHeading, Problem } from '../components/ui';
import { CarDrawing } from '../components/CarDrawing';
import type { OrderSummary, Vehicle } from '../types';

export default function DashboardPage() {
  const { user } = useAuth();
  const orders = useResource<OrderSummary[]>('/orders', true);
  const cars = useResource<Vehicle[]>(user?.role === 'customer' ? '/vehicles' : null, true);
  const customer = user?.role === 'customer';
  const mechanic = user?.role === 'mechanic';
  const active = orders.data?.filter((o) => !closed.has(o.status)) || [];
  const waiting = orders.data?.filter((o) => o.status === 'awaiting_approval').length || 0;
  const complete = orders.data?.filter((o) => o.status === 'completed').length || 0;
  const recent = [...(orders.data || [])]
    .sort((a, b) => Number(closed.has(a.status)) - Number(closed.has(b.status)) || b.id - a.id)
    .slice(0, 5);
  const stats = [
    {
      label: customer ? 'Автомобилей в гараже' : 'Активных заказов',
      value: customer ? cars.data?.length || 0 : active.length,
      icon: customer ? CarFront : ClipboardList,
      color: 'teal',
    },
    { label: 'На согласовании', value: waiting, icon: Clock3, color: 'amber' },
    {
      label: 'В ремонте',
      value: orders.data?.filter((o) => o.status === 'in_progress').length || 0,
      icon: Wrench,
      color: 'blue',
    },
    { label: 'Завершено', value: complete, icon: CheckCheck, color: 'green' },
  ];
  return (
    <>
      <PageHeading
        eyebrow={`${roles[user!.role].toUpperCase()} / ОБЗОР`}
        title={`Здравствуйте, ${user!.full_name.split(' ')[0]}`}
        description={
          customer
            ? 'Ваши автомобили и обслуживание — в одном месте.'
            : mechanic
              ? 'Назначенные вам автомобили и текущие работы.'
              : 'Текущая работа сервиса: от новых заявок до выдачи автомобиля.'
        }
        action={
          customer ? (
            <Link className="button primary" to="/orders?new=1">
              <Plus size={18} />
              Оставить заявку
            </Link>
          ) : (
            <Link className="button secondary" to="/orders">
              Все заказ-наряды
              <ArrowUpRight size={17} />
            </Link>
          )
        }
      />
      <section className="welcome-panel">
        <div>
          <span className="eyebrow">
            {customer ? 'ВНИМАНИЕ К ВАШЕМУ АВТОМОБИЛЮ' : 'КАЖДЫЙ ЭТАП ПОД КОНТРОЛЕМ'}
          </span>
          <h2>
            {customer ? (
              <>
                Вы знаете,
                <br />
                что происходит с машиной.
              </>
            ) : (
              <>
                Сервис работает.
                <br />
                Вы видите главное.
              </>
            )}
          </h2>
          <p>
            {customer
              ? 'Смета до начала работ, актуальный статус и история каждого ремонта.'
              : 'Заявки, согласования и выполнение работ — без потерянных деталей.'}
          </p>
          <Link to={customer ? '/vehicles' : '/orders'}>
            {customer ? 'Перейти в мой гараж' : 'Открыть рабочую очередь'}
            <ArrowRight size={17} />
          </Link>
        </div>
        <CarDrawing className="welcome-car" />
        <span className="welcome-index">СЕРВИС / 01</span>
      </section>
      {orders.loading || cars.loading ? (
        <Loading />
      ) : orders.error || cars.error ? (
        <Problem
          message={orders.error || cars.error}
          retry={() => {
            orders.reload();
            cars.reload();
          }}
        />
      ) : (
        <>
          <div className="stats-grid">
            {stats.map(({ label, value, icon: Icon, color }) => (
              <article className="stat-card" key={label}>
                <div>
                  <span>{label}</span>
                  <strong>{number(value)}</strong>
                </div>
                <span className={`stat-icon ${color}`}>
                  <Icon size={22} />
                </span>
              </article>
            ))}
          </div>
          <div className="dashboard-grid">
            <section className="panel">
              <div className="panel-heading">
                <div>
                  <p className="eyebrow">РАБОЧАЯ ЛЕНТА</p>
                  <h2>{customer ? 'Мои обращения' : 'Заказы в фокусе'}</h2>
                </div>
                <Link className="text-link" to="/orders">
                  Все
                  <ArrowRight size={16} />
                </Link>
              </div>
              {recent.length ? (
                <div className="recent-orders">
                  {recent.map((order) => (
                    <Link className="recent-order" key={order.id} to={`/orders/${order.id}`}>
                      <span className="order-mini-icon">
                        <Wrench size={19} />
                      </span>
                      <div>
                        <strong>Заказ-наряд №{String(order.id).padStart(4, '0')}</strong>
                        <p>
                          {order.vehicle_label && <span>{order.vehicle_label} · </span>}
                          {order.complaint}
                        </p>
                        <small>{date(order.created_at)}</small>
                      </div>
                      <Badge status={order.status} />
                      <ArrowUpRight size={18} />
                    </Link>
                  ))}
                </div>
              ) : (
                <Empty
                  title="Здесь появятся обращения"
                  text={
                    customer
                      ? 'Добавьте автомобиль и оставьте первую заявку на обслуживание.'
                      : 'Когда клиент оставит заявку, она появится в рабочей очереди.'
                  }
                  action={
                    customer && (
                      <Link className="button secondary" to="/orders?new=1">
                        Оставить заявку
                        <ArrowRight size={17} />
                      </Link>
                    )
                  }
                />
              )}
            </section>
            <aside className="panel process-panel">
              <p className="eyebrow">КАК ВСЁ УСТРОЕНО</p>
              <h2>
                Понятный путь
                <br />к готовому авто
              </h2>
              {[
                ['01', 'Заявка и диагностика', 'Опишите проблему. Специалист осмотрит автомобиль.'],
                [
                  '02',
                  'Согласование сметы',
                  'Работы и запчасти с точной стоимостью — до начала ремонта.',
                ],
                ['03', 'Ремонт и выдача', 'Следите за ходом работ. Оплатите при получении.'],
              ].map(([n, title, text]) => (
                <div className="process-step" key={n}>
                  <span>{n}</span>
                  <div>
                    <strong>{title}</strong>
                    <p>{text}</p>
                  </div>
                </div>
              ))}
            </aside>
          </div>
        </>
      )}
    </>
  );
}
