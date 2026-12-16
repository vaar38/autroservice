import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowUpRight, CalendarDays, ClipboardList, Plus, Search } from 'lucide-react';
import { useAuth } from '../auth';
import { send } from '../api';
import { useDebounce, useResource } from '../hooks';
import { date, formNumber, formText, statuses, today } from '../format';
import {
  Badge,
  Button,
  Empty,
  Field,
  Form,
  Loading,
  Modal,
  PageHeading,
  Pagination,
  Problem,
  useToast,
} from '../components/ui';
import type { Order, OrderSummary, Vehicle } from '../types';

export default function OrdersPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [offset, setOffset] = useState(0);
  const [creating, setCreating] = useState(false);
  const debounced = useDebounce(q);
  const resource = useResource<OrderSummary[]>(
    `/orders?limit=20&offset=${offset}${status ? `&status=${status}` : ''}${debounced ? `&q=${encodeURIComponent(debounced)}` : ''}`,
  );
  const customer = user?.role === 'customer';
  const toast = useToast();
  useEffect(() => {
    if (params.get('new') === '1' && customer) setCreating(true);
  }, [params, customer]);
  const closeCreate = () => {
    setCreating(false);
    setParams({}, { replace: true });
  };
  return (
    <>
      <PageHeading
        eyebrow={customer ? 'ИСТОРИЯ ОБСЛУЖИВАНИЯ' : 'РАБОЧАЯ ОЧЕРЕДЬ'}
        title={customer ? 'Мои обращения' : 'Заказ-наряды'}
        description={
          customer
            ? 'Заявки, согласования и история ремонта ваших автомобилей.'
            : 'Заявки клиентов и все этапы работы с автомобилями.'
        }
        action={
          customer && (
            <Button onClick={() => setCreating(true)}>
              <Plus size={18} />
              Оставить заявку
            </Button>
          )
        }
      />
      <div className="filters">
        <label className="search-box">
          <Search size={18} />
          <input
            placeholder="Проблема, марка или госномер"
            aria-label="Поиск заказов"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setOffset(0);
            }}
          />
        </label>
        <select
          aria-label="Статус заказа"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setOffset(0);
          }}
        >
          <option value="">Все статусы</option>
          {Object.entries(statuses).map(([key, title]) => (
            <option value={key} key={key}>
              {title}
            </option>
          ))}
        </select>
        <Button variant="secondary" onClick={resource.reload}>
          Обновить
        </Button>
      </div>
      <div className="order-tabs">
        {[
          ['', 'Все обращения'],
          ['requested', 'Новые заявки'],
          ['in_progress', 'В ремонте'],
          ['ready', 'Готовы к выдаче'],
        ].map(([value, label]) => (
          <button
            key={value}
            className={status === value ? 'active' : ''}
            onClick={() => {
              setStatus(value);
              setOffset(0);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      {resource.loading ? (
        <Loading />
      ) : resource.error ? (
        <Problem message={resource.error} retry={resource.reload} />
      ) : resource.data?.length ? (
        <div className="orders-list">
          {resource.data.map((order) => (
            <Link className="order-list-card" key={order.id} to={`/orders/${order.id}`}>
              <div className="order-list-icon">
                <ClipboardList size={23} />
              </div>
              <div className="order-list-main">
                <div className="order-list-title">
                  <h3>Заказ-наряд №{String(order.id).padStart(4, '0')}</h3>
                  <Badge status={order.status} />
                </div>
                {order.vehicle_label && (
                  <p className="order-vehicle">
                    <strong>{order.vehicle_label}</strong>
                    {order.registration_number && <span> · {order.registration_number}</span>}
                  </p>
                )}
                <p>{order.complaint}</p>
                <div className="order-list-meta">
                  {!customer && order.customer_name && <span>{order.customer_name}</span>}
                  <span>
                    <CalendarDays size={14} />
                    {date(order.created_at)}
                  </span>
                  {order.preferred_date && <span>Желаемая дата: {date(order.preferred_date)}</span>}
                </div>
              </div>
              <ArrowUpRight size={22} />
            </Link>
          ))}
        </div>
      ) : (
        <Empty
          title={q || status ? 'Ничего не найдено' : 'Пока нет обращений'}
          text={
            q || status
              ? 'Измените поисковый запрос или статус.'
              : customer
                ? 'Оставьте заявку, и мы начнём с диагностики вашего автомобиля.'
                : 'Новые заявки клиентов появятся здесь.'
          }
          action={
            customer && !q && !status ? (
              <Button onClick={() => setCreating(true)}>
                <Plus size={17} />
                Оставить заявку
              </Button>
            ) : undefined
          }
        />
      )}
      {!resource.loading && !resource.error && (
        <Pagination
          offset={offset}
          size={20}
          count={resource.data?.length || 0}
          onChange={setOffset}
        />
      )}
      {creating && (
        <NewOrderModal
          selectedVehicle={params.get('vehicle')}
          onClose={closeCreate}
          onCreated={(order) => {
            closeCreate();
            toast('Заявка отправлена в автосервис');
            navigate(`/orders/${order.id}`);
          }}
        />
      )}
    </>
  );
}

function NewOrderModal({
  selectedVehicle,
  onClose,
  onCreated,
}: {
  selectedVehicle: string | null;
  onClose: () => void;
  onCreated: (order: Order) => void;
}) {
  const vehicles = useResource<Vehicle[]>('/vehicles', true);
  return (
    <Modal
      title="Заявка на обслуживание"
      description="Опишите, что беспокоит. Точную стоимость согласуем после диагностики."
      onClose={onClose}
    >
      {vehicles.loading ? (
        <Loading />
      ) : vehicles.error ? (
        <Problem message={vehicles.error} retry={vehicles.reload} />
      ) : vehicles.data?.length ? (
        <Form
          submitLabel="Отправить заявку"
          onCancel={onClose}
          onSubmit={async (data) => {
            const result = await send<Order>('/orders', 'POST', {
              vehicle_id: formNumber(data, 'vehicle_id'),
              complaint: formText(data, 'complaint'),
              preferred_date: formText(data, 'preferred_date') || null,
            });
            onCreated(result);
          }}
        >
          <Field label="Автомобиль">
            <select
              name="vehicle_id"
              defaultValue={selectedVehicle || vehicles.data[0].id}
              required
            >
              {vehicles.data.map((car) => (
                <option value={car.id} key={car.id}>
                  {car.brand} {car.model} · {car.registration_number}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Что случилось?" hint="Опишите симптомы и когда они появляются.">
            <textarea
              name="complaint"
              rows={4}
              maxLength={5000}
              required
              placeholder="Например: появился стук в передней подвеске на неровностях"
            />
          </Field>
          <Field
            label="Желаемая дата · необязательно"
            hint="Это пожелание, а не подтверждённое время записи."
          >
            <input name="preferred_date" type="date" min={today()} />
          </Field>
        </Form>
      ) : (
        <Empty
          title="Сначала добавьте автомобиль"
          text="Для заявки нужна карточка вашего автомобиля."
          action={
            <Link className="button primary" to="/vehicles">
              Перейти в гараж
              <ArrowUpRight size={17} />
            </Link>
          }
        />
      )}
    </Modal>
  );
}
