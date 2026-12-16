import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Banknote, CheckCheck, Clock3, Wrench } from 'lucide-react';
import { useResource } from '../hooks';
import { date, formText, money, number } from '../format';
import { Empty, Field, Form, Loading, PageHeading, Problem } from '../components/ui';
import type { Report } from '../types';

const iso = (value: Date) => value.toISOString().slice(0, 10);
export default function ReportsPage() {
  const end = iso(new Date());
  const start = iso(new Date(Date.now() - 29 * 86400000));
  const [period, setPeriod] = useState({ from: start, to: end });
  const resource = useResource<Report>(
    `/admin/reports?date_from=${period.from}&date_to=${period.to}`,
  );
  const report = resource.data;
  return (
    <>
      <PageHeading
        eyebrow="ПОКАЗАТЕЛИ АВТОСЕРВИСА"
        title="Отчёты"
        description="Выдача автомобилей и полученная выручка за выбранный период."
      />
      <div className="panel report-filters">
        <Form
          submitLabel="Показать отчёт"
          onSubmit={async (data) => {
            const from = formText(data, 'from');
            const to = formText(data, 'to');
            if (from > to) throw new Error('Дата начала не может быть позже даты окончания');
            if ((Date.parse(to) - Date.parse(from)) / 86400000 > 366)
              throw new Error('Выберите период не длиннее 367 дней');
            if (period.from === from && period.to === to) resource.reload();
            else setPeriod({ from, to });
          }}
        >
          <div className="form-grid">
            <Field label="Начало периода">
              <input name="from" type="date" defaultValue={period.from} required />
            </Field>
            <Field label="Конец периода">
              <input name="to" type="date" defaultValue={period.to} required />
            </Field>
          </div>
        </Form>
      </div>
      {resource.loading ? (
        <Loading />
      ) : resource.error ? (
        <Problem message={resource.error} retry={resource.reload} />
      ) : (
        report && (
          <>
            <div className="section-caption">
              <span>
                {date(report.date_from)} — {date(report.date_to)}
              </span>
              <span>Границы суток по UTC</span>
            </div>
            <div className="stats-grid">
              {[
                {
                  label: 'Полученная выручка',
                  value: money(report.revenue),
                  icon: Banknote,
                  color: 'teal',
                },
                {
                  label: 'Выдано автомобилей',
                  value: number(report.completed_orders),
                  icon: CheckCheck,
                  color: 'green',
                },
                {
                  label: 'От начала до выдачи',
                  value: report.average_repair_hours
                    ? `${new Intl.NumberFormat('ru-RU').format(Number(report.average_repair_hours))} ч`
                    : '—',
                  icon: Clock3,
                  color: 'amber',
                },
                {
                  label: 'Активных заказов сейчас',
                  value: number(report.active_orders),
                  icon: Wrench,
                  color: 'blue',
                },
              ].map(({ label, value, icon: Icon, color }) => (
                <article className="stat-card" key={label}>
                  <div>
                    <span>{label}</span>
                    <strong className="report-stat-value">{value}</strong>
                  </div>
                  <span className={`stat-icon ${color}`}>
                    <Icon size={22} />
                  </span>
                </article>
              ))}
            </div>
            <div className="report-grid">
              <section className="panel">
                <div className="panel-heading">
                  <div>
                    <p className="eyebrow">ТЕКУЩЕЕ СОСТОЯНИЕ</p>
                    <h2>Загрузка механиков</h2>
                  </div>
                </div>
                {report.mechanics.length ? (
                  <div className="mechanic-loads">
                    {report.mechanics.map((mechanic) => (
                      <div key={mechanic.mechanic_id}>
                        <div>
                          <strong>{mechanic.full_name}</strong>
                          <span>{mechanic.active_orders} заказов</span>
                        </div>
                        <div className="load-track">
                          <span
                            style={{
                              width: `${(mechanic.active_orders / Math.max(1, ...report.mechanics.map((m) => m.active_orders))) * 100}%`,
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <Empty
                    title="Механики не добавлены"
                    text="Добавьте сотрудников в разделе пользователей."
                  />
                )}
              </section>
              <section className="panel revenue-note">
                <span className="eyebrow">НЕЗАВЕРШЁННЫЕ ЗАКАЗЫ</span>
                <h2>{money(report.approved_open_amount)}</h2>
                <p>
                  Стоимость согласованных смет по открытым заказам. Это будущая оплата — в выручку
                  она не включена.
                </p>
                <Link className="text-link" to="/orders">
                  К заказ-нарядам
                  <ArrowRight size={17} />
                </Link>
              </section>
            </div>
            <section className="panel">
              <div className="panel-heading">
                <div>
                  <p className="eyebrow">НУЖНО ПОПОЛНИТЬ</p>
                  <h2>Запчасти с низким остатком</h2>
                </div>
                <Link className="text-link" to="/stock?low=1">
                  На склад
                  <ArrowRight size={17} />
                </Link>
              </div>
              {report.low_stock.length ? (
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Запчасть</th>
                        <th className="align-right">На складе</th>
                        <th className="align-right">Резерв</th>
                        <th className="align-right">Свободно</th>
                        <th className="align-right">Минимум</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.low_stock.map((part) => (
                        <tr key={part.id}>
                          <td>
                            <strong>{part.name}</strong>
                            <small className="cell-note">{part.sku}</small>
                          </td>
                          <td className="align-right">{part.stock_quantity}</td>
                          <td className="align-right">{part.reserved_quantity}</td>
                          <td className="align-right">
                            <span className="low-count">{part.available_quantity}</span>
                          </td>
                          <td className="align-right">{part.minimum_stock}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <Empty
                  title="Запчастей достаточно"
                  text="Свободные остатки всех активных деталей выше установленного минимума."
                />
              )}
            </section>
            <p className="muted small report-footnote">
              Выручка учитывает оплаты завершённых заказов по дате получения денег. Время от начала
              ремонта до выдачи включает ожидание получения автомобиля. Загрузка и остатки отражают
              текущее состояние.
            </p>
          </>
        )
      )}
    </>
  );
}
