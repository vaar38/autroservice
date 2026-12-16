import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowRight,
  Camera,
  Check,
  CheckCheck,
  CircleCheck,
  Clock3,
  Download,
  FileText,
  ImagePlus,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserRound,
  Wrench,
} from 'lucide-react';
import { api, apiBlob, send } from '../api';
import { useAuth } from '../auth';
import { useResource } from '../hooks';
import {
  beforeRepair,
  closed,
  date,
  estimateStatuses,
  formNumber,
  formText,
  money,
  number,
  statuses,
  stockStatuses,
} from '../format';
import {
  BackLink,
  Badge,
  Button,
  Confirm,
  Field,
  Form,
  Loading,
  Modal,
  Problem,
  useToast,
} from '../components/ui';
import { EstimateEditor } from '../components/EstimateEditor';
import { PrintOrder } from '../components/PrintOrder';
import type { Employee, Order, ServiceLine } from '../types';

interface Confirmation {
  title: string;
  text: string;
  label: string;
  suffix: string;
  reason?: boolean;
  danger?: boolean;
  customerPath?: boolean;
  values?: Record<string, unknown>;
}

export default function OrderDetailPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const resource = useResource<Order>(`/orders/${id}`);
  const order = resource.data;
  const manage = user?.role === 'advisor' || user?.role === 'admin';
  const work = user?.role === 'mechanic' || user?.role === 'admin';
  const customer = user?.role === 'customer';
  const employees = useResource<Employee[]>(manage ? '/staff/employees' : null);
  const [dialog, setDialog] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [task, setTask] = useState<ServiceLine | null>(null);
  const [selectedId, setSelectedId] = useState<number>();
  const toast = useToast();
  const latest = order?.estimates.at(-1);
  const estimate = order?.estimates.find((e) => e.id === selectedId) || latest;
  async function action(
    suffix: string,
    values: Record<string, unknown> = {},
    customerPath = false,
    method = 'POST',
  ) {
    const updated = await send<Order>(
      `${customerPath ? '/orders' : '/staff/orders'}/${id}${suffix}`,
      method,
      { expected_version: order!.version, ...values },
    );
    resource.setData(updated);
    setDialog(null);
    setConfirmation(null);
    setTask(null);
    setSelectedId(undefined);
    toast('Изменения сохранены');
  }
  if (resource.loading) return <Loading label="Открываем заказ-наряд…" />;
  if (resource.error || !order)
    return (
      <>
        <BackLink onClick={() => navigate('/orders')}>К списку обращений</BackLink>
        <Problem message={resource.error || 'Заказ не найден'} retry={resource.reload} />
      </>
    );
  const canCancel = beforeRepair.has(order.status) && (customer || manage);
  const allDone = latest?.services.every((s) => s.task_status === 'completed');
  const approvedEstimate = order.estimates.find((e) => e.status === 'approved');
  const messages = {
    requested: ['Заявка отправлена', 'Приёмщик рассмотрит обращение и примет автомобиль в работу.'],
    new: [
      'Автомобиль принят',
      order.mechanic
        ? 'Механик назначен. Следующий шаг — диагностика.'
        : 'Назначьте механика, чтобы начать диагностику.',
    ],
    diagnosing: ['Проводим диагностику', 'После осмотра подготовим смету работ и запчастей.'],
    awaiting_approval: [
      'Смета ждёт решения',
      customer
        ? 'Проверьте работы и стоимость. Ремонт начнётся только после вашего согласия.'
        : 'Клиенту доступна актуальная версия сметы в личном кабинете.',
    ],
    approved: ['Стоимость согласована', 'Запчасти зарезервированы. Можно приступать к ремонту.'],
    in_progress: ['Автомобиль в ремонте', 'Работы выполняются по согласованной смете.'],
    ready: [
      'Автомобиль готов к выдаче',
      order.payment
        ? 'Оплата учтена. Осталось оформить выдачу автомобиля.'
        : 'Работы завершены. Оплата — при получении автомобиля.',
    ],
    completed: ['Обслуживание завершено', 'Автомобиль выдан. Заказ и история работ сохранены.'],
    cancelled: ['Заказ отменён', 'Работы не начинались. Зарезервированные запчасти освобождены.'],
    rejected: ['Заявка отклонена', 'Причина решения указана в истории заказа.'],
  }[order.status];
  return (
    <>
      <div className="order-screen">
        <BackLink onClick={() => navigate('/orders')}>К списку обращений</BackLink>
        <div className="order-detail-heading">
          <div>
            <p className="eyebrow">СОЗДАН {date(order.created_at).toUpperCase()}</p>
            <h1>Заказ-наряд №{String(order.id).padStart(4, '0')}</h1>
            <p className="muted">
              {order.vehicle.brand} {order.vehicle.model}
              <span className="inline-dot">·</span>
              <span className="license-plate small-plate">{order.vehicle.registration_number}</span>
            </p>
          </div>
          <div className="order-heading-buttons">
            <Badge status={order.status} />
            <Button variant="secondary" onClick={resource.reload} aria-label="Обновить заказ">
              <RefreshCw size={17} />
            </Button>
            <Button variant="secondary" onClick={() => window.print()}>
              <Printer size={17} />
              Печать
            </Button>
          </div>
        </div>
        <section className={`order-status-banner status-banner-${order.status}`}>
          <div className="status-banner-icon">
            {closed.has(order.status) ? <CheckCheck size={25} /> : <Wrench size={24} />}
          </div>
          <div>
            <h2>{messages[0]}</h2>
            <p>{messages[1]}</p>
          </div>
          <div className="status-actions">
            {manage && order.status === 'requested' && (
              <>
                <Button onClick={() => setDialog('accept')}>
                  Принять автомобиль
                  <ArrowRight size={17} />
                </Button>
                <Button
                  variant="ghost"
                  onClick={() =>
                    setConfirmation({
                      title: 'Отклонить заявку?',
                      text: 'Укажите причину. Клиент увидит её в истории обращения.',
                      label: 'Отклонить',
                      suffix: '/reject',
                      reason: true,
                      danger: true,
                    })
                  }
                >
                  Отклонить
                </Button>
              </>
            )}
            {manage && order.status === 'new' && (
              <Button onClick={() => setDialog('assign')}>
                {order.mechanic ? 'Изменить механика' : 'Назначить механика'}
              </Button>
            )}
            {work && order.status === 'new' && order.mechanic_id && (
              <Button
                onClick={() =>
                  setConfirmation({
                    title: 'Начать диагностику?',
                    text: 'Заказ перейдёт на этап диагностики автомобиля.',
                    label: 'Начать диагностику',
                    suffix: '/diagnosis/start',
                  })
                }
              >
                Начать диагностику
              </Button>
            )}
            {work && order.status === 'diagnosing' && (
              <Button onClick={() => setDialog('diagnosis')}>
                <Pencil size={16} />
                {order.diagnosis ? 'Изменить диагноз' : 'Внести диагноз'}
              </Button>
            )}
            {manage &&
              order.status === 'diagnosing' &&
              order.diagnosis &&
              latest?.status !== 'draft' && (
                <Button onClick={() => setDialog('estimate')}>
                  <Plus size={17} />
                  Подготовить смету
                </Button>
              )}
            {customer && order.status === 'awaiting_approval' && latest?.status === 'sent' && (
              <>
                <Button
                  onClick={() =>
                    setConfirmation({
                      title: 'Согласовать смету?',
                      text: `Стоимость работ и запчастей — ${money(latest.total_amount)}. После согласования сервис сможет начать ремонт.`,
                      label: 'Согласовать смету',
                      suffix: `/estimates/${latest.id}/approve`,
                      customerPath: true,
                      values: { revision: latest.revision },
                    })
                  }
                >
                  <Check size={17} />
                  Согласовать смету
                </Button>
                <Button
                  variant="secondary"
                  onClick={() =>
                    setConfirmation({
                      title: 'Отклонить смету?',
                      text: 'Расскажите, что нужно изменить. Приёмщик сможет подготовить новую версию.',
                      label: 'Отклонить смету',
                      suffix: `/estimates/${latest.id}/reject`,
                      customerPath: true,
                      reason: true,
                      values: { revision: latest.revision },
                    })
                  }
                >
                  Не согласен
                </Button>
              </>
            )}
            {work && order.status === 'approved' && (
              <Button
                onClick={() =>
                  setConfirmation({
                    title: 'Начать ремонт?',
                    text: 'Зарезервированные запчасти будут списаны со склада. После начала ремонта отменить заказ и изменить смету нельзя.',
                    label: 'Начать ремонт',
                    suffix: '/repair/start',
                  })
                }
              >
                Начать ремонт
                <ArrowRight size={17} />
              </Button>
            )}
            {work && order.status === 'in_progress' && (
              <Button
                disabled={!allDone}
                onClick={() =>
                  setConfirmation({
                    title: 'Завершить ремонт?',
                    text: 'Все работы выполнены. Заказ перейдёт в статус «Готов к выдаче».',
                    label: 'Готов к выдаче',
                    suffix: '/ready',
                  })
                }
              >
                <CircleCheck size={17} />
                Готов к выдаче
              </Button>
            )}
            {manage && order.status === 'ready' && !order.payment && (
              <Button onClick={() => setDialog('payment')}>
                Учесть оплату
                <ArrowRight size={17} />
              </Button>
            )}
            {manage && order.status === 'ready' && order.payment && (
              <Button
                onClick={() =>
                  setConfirmation({
                    title: 'Выдать автомобиль?',
                    text: 'Подтвердите передачу автомобиля клиенту. Заказ будет завершён.',
                    label: 'Выдать автомобиль',
                    suffix: '/complete',
                  })
                }
              >
                Выдать автомобиль
                <CheckCheck size={17} />
              </Button>
            )}
          </div>
        </section>
        <div className="order-detail-grid">
          <div className="order-primary">
            <section className="panel">
              <div className="panel-heading">
                <div>
                  <p className="eyebrow">ОБРАЩЕНИЕ КЛИЕНТА</p>
                  <h2>Что нужно проверить</h2>
                </div>
                <FileText size={23} className="muted" />
              </div>
              <p className="complaint-text">{order.complaint}</p>
              <div className="info-pairs">
                <div>
                  <span>Желаемая дата</span>
                  <strong>{date(order.preferred_date)}</strong>
                </div>
                <div>
                  <span>Пробег при приёме</span>
                  <strong>
                    {order.mileage_at_intake === null
                      ? 'Приём не оформлен'
                      : `${number(order.mileage_at_intake)} км`}
                  </strong>
                </div>
              </div>
              {order.diagnosis && (
                <div className="diagnosis-block">
                  <span>
                    <Wrench size={17} />
                    Результат диагностики
                  </span>
                  <p>{order.diagnosis}</p>
                </div>
              )}
            </section>
            <section className="panel estimate-panel">
              <div className="panel-heading">
                <div>
                  <p className="eyebrow">РАБОТЫ И ЗАПЧАСТИ</p>
                  <h2>Смета обслуживания</h2>
                </div>
                {order.estimates.length > 1 && (
                  <select
                    aria-label="Версия сметы"
                    value={estimate?.id || ''}
                    onChange={(e) => setSelectedId(Number(e.target.value))}
                  >
                    {[...order.estimates].reverse().map((e) => (
                      <option value={e.id} key={e.id}>
                        Версия {e.revision} · {estimateStatuses[e.status]}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              {estimate ? (
                <>
                  <div className="estimate-caption">
                    <span>
                      Версия {estimate.revision}
                      <span className="inline-dot">·</span>
                      {date(estimate.created_at)}
                    </span>
                    <span className={`tag estimate-${estimate.status}`}>
                      {estimateStatuses[estimate.status]}
                    </span>
                  </div>
                  <div className="table-scroll">
                    <table className="estimate-table">
                      <thead>
                        <tr>
                          <th>Наименование</th>
                          <th>Кол-во</th>
                          <th className="align-right">Цена</th>
                          <th className="align-right">Сумма</th>
                        </tr>
                      </thead>
                      <tbody>
                        {estimate.services.length > 0 && (
                          <tr className="table-group">
                            <td colSpan={4}>Работы</td>
                          </tr>
                        )}
                        {estimate.services.map((row) => (
                          <tr key={`s-${row.id}`}>
                            <td>{row.name_snapshot}</td>
                            <td>{row.quantity}</td>
                            <td className="align-right">{money(row.unit_price)}</td>
                            <td className="align-right">
                              {money(Number(row.unit_price) * row.quantity)}
                            </td>
                          </tr>
                        ))}
                        {estimate.parts.length > 0 && (
                          <tr className="table-group">
                            <td colSpan={4}>Запчасти</td>
                          </tr>
                        )}
                        {estimate.parts.map((row) => (
                          <tr key={`p-${row.id}`}>
                            <td>
                              {row.name_snapshot}
                              <small className="cell-note">{stockStatuses[row.stock_status]}</small>
                            </td>
                            <td>{row.quantity}</td>
                            <td className="align-right">{money(row.unit_price)}</td>
                            <td className="align-right">
                              {money(Number(row.unit_price) * row.quantity)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="estimate-total">
                    <span>Итого по смете</span>
                    <strong>{money(estimate.total_amount)}</strong>
                  </div>
                  {estimate.decision_reason && (
                    <div className="notice">Причина отклонения: {estimate.decision_reason}</div>
                  )}
                  {manage && estimate.id === latest?.id && estimate.status === 'draft' && (
                    <div className="estimate-buttons">
                      <Button variant="secondary" onClick={() => setDialog('edit-estimate')}>
                        <Pencil size={16} />
                        Изменить состав
                      </Button>
                      <Button
                        onClick={() =>
                          setConfirmation({
                            title: 'Отправить смету клиенту?',
                            text: `Клиент получит версию ${estimate.revision} на сумму ${money(estimate.total_amount)}. После отправки состав и цены зафиксируются.`,
                            label: 'Отправить на согласование',
                            suffix: `/estimates/${estimate.id}/send`,
                          })
                        }
                      >
                        На согласование
                        <ArrowRight size={17} />
                      </Button>
                    </div>
                  )}
                  {manage && ['awaiting_approval', 'approved'].includes(order.status) && (
                    <div className="estimate-buttons">
                      <Button variant="secondary" onClick={() => setDialog('new-estimate')}>
                        <Plus size={17} />
                        Новая версия сметы
                      </Button>
                    </div>
                  )}
                </>
              ) : (
                <div className="empty compact">
                  <FileText size={29} />
                  <h3>Смета ещё не подготовлена</h3>
                  <p>Работы и запчасти появятся здесь после диагностики.</p>
                </div>
              )}
            </section>
            {order.status === 'in_progress' ||
            order.status === 'ready' ||
            order.status === 'completed' ? (
              <section className="panel">
                <div className="panel-heading">
                  <div>
                    <p className="eyebrow">ВЫПОЛНЕНИЕ</p>
                    <h2>Работы по заказу</h2>
                  </div>
                  <span className="tag">
                    {approvedEstimate?.services.filter((s) => s.task_status === 'completed')
                      .length || 0}{' '}
                    / {approvedEstimate?.services.length || 0}
                  </span>
                </div>
                {approvedEstimate?.services.length ? (
                  <div className="task-list">
                    {approvedEstimate.services.map((row) => (
                      <div className={`task-row task-${row.task_status}`} key={row.id}>
                        <span className="task-state">
                          {row.task_status === 'completed' ? (
                            <Check size={18} />
                          ) : row.task_status === 'in_progress' ? (
                            <Wrench size={17} />
                          ) : (
                            <Clock3 size={17} />
                          )}
                        </span>
                        <div>
                          <strong>{row.name_snapshot}</strong>
                          <p>
                            {row.task_status === 'pending'
                              ? 'Ожидает выполнения'
                              : row.task_status === 'in_progress'
                                ? 'Выполняется'
                                : 'Завершена'}
                          </p>
                          {row.result_note && <small>{row.result_note}</small>}
                        </div>
                        {work &&
                          order.status === 'in_progress' &&
                          row.task_status !== 'completed' && (
                            <Button
                              variant="secondary"
                              onClick={() =>
                                row.task_status === 'pending'
                                  ? setConfirmation({
                                      title: 'Приступить к работе?',
                                      text: row.name_snapshot,
                                      label: 'Начать работу',
                                      suffix: `/tasks/${row.id}`,
                                      values: { task_status: 'in_progress' },
                                    })
                                  : setTask(row)
                              }
                            >
                              {row.task_status === 'pending' ? 'Начать' : 'Завершить'}
                            </Button>
                          )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="muted">
                    В смете только запчасти. После списания можно отметить готовность автомобиля.
                  </p>
                )}
              </section>
            ) : null}
            <PhotoPanel
              order={order}
              canEdit={!closed.has(order.status) && (!customer || order.status === 'requested')}
              onUpdate={resource.setData}
            />
          </div>
          <aside className="order-secondary">
            <section className="panel car-info">
              <span className="eyebrow">АВТОМОБИЛЬ</span>
              <h2>
                {order.vehicle.brand} {order.vehicle.model}
              </h2>
              <span className="license-plate">{order.vehicle.registration_number}</span>
              <dl className="detail-list">
                <div>
                  <dt>Год</dt>
                  <dd>{order.vehicle.release_year}</dd>
                </div>
                <div>
                  <dt>VIN</dt>
                  <dd>{order.vehicle.vin || 'Не указан'}</dd>
                </div>
                <div>
                  <dt>Пробег</dt>
                  <dd>{number(order.vehicle.mileage)} км</dd>
                </div>
              </dl>
              <div className="person-block">
                <UserRound size={19} />
                <div>
                  <strong>{order.customer.full_name}</strong>
                  <span>{order.customer.phone || order.customer.email}</span>
                </div>
              </div>
              <dl className="detail-list staff-list">
                <div>
                  <dt>Приёмщик</dt>
                  <dd>{order.advisor?.full_name || 'Не назначен'}</dd>
                </div>
                <div>
                  <dt>Механик</dt>
                  <dd>{order.mechanic?.full_name || 'Не назначен'}</dd>
                </div>
              </dl>
              {manage &&
                beforeRepair.has(order.status) &&
                order.status !== 'requested' &&
                order.status !== 'new' && (
                  <Button variant="ghost" onClick={() => setDialog('assign')}>
                    <Pencil size={14} />
                    Переназначить механика
                  </Button>
                )}
            </section>
            {order.payment && (
              <section className="panel payment-receipt">
                <span className="receipt-icon">
                  <ShieldCheck size={23} />
                </span>
                <h3>Оплата получена</h3>
                <strong>{money(order.payment.amount)}</strong>
                <p>
                  {order.payment.method === 'cash' ? 'Наличные' : 'Банковская карта'}
                  <span className="inline-dot">·</span>
                  {date(order.payment.paid_at)}
                </p>
              </section>
            )}
            <section className="panel">
              <div className="panel-heading">
                <h2>История заказа</h2>
              </div>
              <ol className="timeline">
                {[...order.history].reverse().map((event, index) => (
                  <li key={event.id} className={index === 0 ? 'current' : ''}>
                    <span className="timeline-dot" />
                    <strong>{statuses[event.new_status]}</strong>
                    <time>{date(event.created_at, true)}</time>
                    <p>
                      {event.reason ||
                        [order.customer, order.advisor, order.mechanic].find(
                          (u) => u?.id === event.actor_id,
                        )?.full_name ||
                        'Сотрудник сервиса'}
                    </p>
                  </li>
                ))}
              </ol>
            </section>
            {canCancel && (
              <button
                className="cancel-order"
                onClick={() =>
                  setConfirmation({
                    title: 'Отменить заказ?',
                    text: 'Работы ещё не начинались. Резерв запчастей будет освобождён, история сохранится.',
                    label: 'Отменить заказ',
                    suffix: '/cancel',
                    customerPath: true,
                    reason: true,
                    danger: true,
                  })
                }
              >
                Отменить {order.status === 'requested' ? 'заявку' : 'заказ'}
              </button>
            )}
          </aside>
        </div>
        {confirmation && (
          <Confirm
            {...confirmation}
            onClose={() => setConfirmation(null)}
            onConfirm={async (data) => {
              const method = confirmation.suffix.startsWith('/tasks/') ? 'PATCH' : 'POST';
              await action(
                confirmation.suffix,
                {
                  ...confirmation.values,
                  ...(confirmation.reason ? { reason: formText(data, 'reason') } : {}),
                },
                confirmation.customerPath,
                method,
              );
            }}
          />
        )}
        {dialog === 'accept' && (
          <Modal
            title="Приём автомобиля"
            description={`${order.vehicle.brand} ${order.vehicle.model} · ${order.vehicle.registration_number}`}
            onClose={() => setDialog(null)}
          >
            <Form
              submitLabel="Принять автомобиль"
              onCancel={() => setDialog(null)}
              onSubmit={async (data) =>
                action('/accept', { mileage_at_intake: formNumber(data, 'mileage_at_intake') })
              }
            >
              <Field label="Пробег при приёме, км" hint="Не меньше пробега в карточке автомобиля">
                <input
                  type="number"
                  name="mileage_at_intake"
                  min={order.vehicle.mileage}
                  max={10000000}
                  defaultValue={order.vehicle.mileage}
                  required
                  autoFocus
                />
              </Field>
            </Form>
          </Modal>
        )}
        {dialog === 'assign' && (
          <Modal title="Ответственный механик" onClose={() => setDialog(null)}>
            {employees.loading ? (
              <Loading />
            ) : employees.error ? (
              <Problem message={employees.error} retry={employees.reload} />
            ) : (
              <Form
                submitLabel="Назначить механика"
                onCancel={() => setDialog(null)}
                onSubmit={async (data) =>
                  action('/assign', { mechanic_id: formNumber(data, 'mechanic_id') })
                }
              >
                <Field label="Механик">
                  <select name="mechanic_id" required defaultValue={order.mechanic_id || ''}>
                    <option value="" disabled>
                      Выберите сотрудника
                    </option>
                    {employees.data
                      ?.filter((e) => e.role === 'mechanic')
                      .map((e) => (
                        <option value={e.id} key={e.id}>
                          {e.full_name}
                        </option>
                      ))}
                  </select>
                </Field>
              </Form>
            )}
          </Modal>
        )}
        {dialog === 'diagnosis' && (
          <Modal title="Результат диагностики" onClose={() => setDialog(null)}>
            <Form
              onCancel={() => setDialog(null)}
              onSubmit={async (data) =>
                action('/diagnosis', { diagnosis: formText(data, 'diagnosis') }, false, 'PATCH')
              }
            >
              <Field label="Диагноз и рекомендации">
                <textarea
                  rows={5}
                  name="diagnosis"
                  defaultValue={order.diagnosis || ''}
                  required
                  maxLength={5000}
                  autoFocus
                  placeholder="Что обнаружено и какие работы необходимы"
                />
              </Field>
            </Form>
          </Modal>
        )}
        {['estimate', 'new-estimate', 'edit-estimate'].includes(dialog || '') && (
          <Modal
            title={dialog === 'edit-estimate' ? 'Изменить черновик сметы' : 'Подготовить смету'}
            description={
              dialog === 'new-estimate'
                ? 'Предыдущая смета уйдёт в архив, её резерв освободится. Потребуется новое согласование клиента.'
                : 'Добавьте работы и запчасти. Итоговую сумму проверит сервер.'
            }
            onClose={() => setDialog(null)}
            wide
          >
            <EstimateEditor
              estimate={dialog !== 'estimate' ? latest : undefined}
              onCancel={() => setDialog(null)}
              onSave={async (body) =>
                action(
                  dialog === 'edit-estimate' ? `/estimates/${latest!.id}` : '/estimates',
                  { ...body },
                  false,
                  dialog === 'edit-estimate' ? 'PUT' : 'POST',
                )
              }
            />
          </Modal>
        )}
        {dialog === 'payment' && (
          <Modal
            title="Учесть оплату"
            description="Подтвердите после фактического получения полной суммы от клиента."
            onClose={() => setDialog(null)}
          >
            <Form
              submitLabel="Подтвердить оплату"
              onCancel={() => setDialog(null)}
              onSubmit={async (data) =>
                action('/payment', {
                  amount: approvedEstimate!.total_amount,
                  method: formText(data, 'method'),
                })
              }
            >
              <div className="payment-amount">
                <span>К оплате по согласованной смете</span>
                <strong>{money(approvedEstimate?.total_amount || '0')}</strong>
              </div>
              <Field label="Способ оплаты">
                <select name="method">
                  <option value="cash">Наличные</option>
                  <option value="card">Банковская карта</option>
                </select>
              </Field>
            </Form>
          </Modal>
        )}
        {task && (
          <Modal
            title="Завершить работу"
            description={task.name_snapshot}
            onClose={() => setTask(null)}
          >
            <Form
              submitLabel="Работа выполнена"
              onCancel={() => setTask(null)}
              onSubmit={async (data) =>
                action(
                  `/tasks/${task.id}`,
                  { task_status: 'completed', result_note: formText(data, 'result_note') },
                  false,
                  'PATCH',
                )
              }
            >
              <Field label="Результат выполнения">
                <textarea
                  name="result_note"
                  rows={3}
                  maxLength={5000}
                  required
                  placeholder="Что выполнено и проверено"
                  autoFocus
                />
              </Field>
            </Form>
          </Modal>
        )}
      </div>
      <PrintOrder order={order} />
    </>
  );
}

function PhotoPanel({
  order,
  canEdit,
  onUpdate,
}: {
  order: Order;
  canEdit: boolean;
  onUpdate: (order: Order) => void;
}) {
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const [uploading, setUploading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [zoom, setZoom] = useState(false);
  const [revision, setRevision] = useState(0);
  const toast = useToast();
  useEffect(() => {
    if (!order.has_photo) {
      setUrl('');
      return;
    }
    const controller = new AbortController();
    let objectUrl = '';
    setError('');
    setUrl('');
    apiBlob(`/orders/${order.id}/photo`, controller.signal)
      .then((blob) => {
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [order.id, order.has_photo, revision]);
  return (
    <section className="panel">
      <div className="panel-heading">
        <div>
          <p className="eyebrow">ДЕТАЛИ ОСМОТРА</p>
          <h2>Фото автомобиля</h2>
        </div>
        {canEdit && (
          <Button variant="secondary" onClick={() => setUploading(true)}>
            <ImagePlus size={17} />
            {order.has_photo ? 'Заменить' : 'Добавить фото'}
          </Button>
        )}
      </div>
      {error ? (
        <Problem message={error} retry={() => setRevision((n) => n + 1)} />
      ) : url ? (
        <div className="inspection-photo">
          <button onClick={() => setZoom(true)} aria-label="Увеличить фото осмотра">
            <img src={url} alt="Фото осмотра автомобиля" />
          </button>
          <div>
            <span>Фото осмотра</span>
            <a href={url} download={`order-${order.id}.jpg`} className="text-link">
              <Download size={15} />
              Скачать
            </a>
            {canEdit && (
              <button
                className="icon-button danger-text"
                aria-label="Удалить фото"
                onClick={() => setDeleting(true)}
              >
                <Trash2 size={17} />
              </button>
            )}
          </div>
        </div>
      ) : order.has_photo ? (
        <Loading label="Загружаем фото…" />
      ) : (
        <div className="photo-placeholder">
          <Camera size={28} />
          <p>Фото осмотра пока не прикреплено</p>
          <span>Одно изображение JPEG, PNG или WebP до 5 МБ</span>
        </div>
      )}
      {uploading && (
        <Modal title="Фото осмотра" onClose={() => setUploading(false)}>
          <Form
            submitLabel="Загрузить фото"
            onCancel={() => setUploading(false)}
            onSubmit={async (data) => {
              const file = data.get('file') as File;
              if (!file?.size) throw new Error('Выберите изображение');
              if (file.size > 5 * 1024 * 1024)
                throw new Error('Изображение должно быть не больше 5 МБ');
              data.set('expected_version', String(order.version));
              const updated = await api<Order>(`/orders/${order.id}/photo`, {
                method: 'PUT',
                body: data,
              });
              onUpdate(updated);
              setUploading(false);
              setRevision((n) => n + 1);
              toast('Фото сохранено');
            }}
          >
            <Field label="Изображение" hint="JPEG, PNG или WebP, до 5 МБ и 20 Мп">
              <input name="file" type="file" accept="image/jpeg,image/png,image/webp" required />
            </Field>
          </Form>
        </Modal>
      )}
      {deleting && (
        <Confirm
          title="Удалить фото осмотра?"
          text="Изображение будет удалено из карточки заказа."
          danger
          label="Удалить фото"
          onClose={() => setDeleting(false)}
          onConfirm={async () => {
            const updated = await send<Order>(`/orders/${order.id}/photo`, 'DELETE', {
              expected_version: order.version,
            });
            onUpdate(updated);
            setDeleting(false);
            toast('Фото удалено');
          }}
        />
      )}
      {zoom && (
        <Modal title="Фото осмотра" onClose={() => setZoom(false)} wide>
          <img className="photo-zoom" src={url} alt="Фото осмотра автомобиля в полном размере" />
        </Modal>
      )}
    </section>
  );
}
