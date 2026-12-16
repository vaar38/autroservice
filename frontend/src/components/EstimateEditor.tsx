import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useResource } from '../hooks';
import { Button, Field, Form, Loading, Problem } from './ui';
import { money } from '../format';
import type { Estimate, Part, Service } from '../types';

interface Line {
  itemId: number;
  quantity: number;
  price: string;
}
export interface EstimatePayload {
  services: { service_id: number; quantity: number; unit_price: string }[];
  parts: { part_id: number; quantity: number; unit_price: string }[];
}

export function EstimateEditor({
  estimate,
  onSave,
  onCancel,
}: {
  estimate?: Estimate;
  onSave: (body: EstimatePayload) => Promise<void>;
  onCancel: () => void;
}) {
  const services = useResource<Service[]>('/services', true);
  const parts = useResource<Part[]>('/staff/parts', true);
  const [serviceRows, setServices] = useState<Line[]>(
    estimate?.services.map((r) => ({
      itemId: r.service_id,
      quantity: r.quantity,
      price: r.unit_price,
    })) || [],
  );
  const [partRows, setParts] = useState<Line[]>(
    estimate?.parts.map((r) => ({
      itemId: r.part_id,
      quantity: r.quantity,
      price: r.unit_price,
    })) || [],
  );
  const [serviceId, setServiceId] = useState('');
  const [partId, setPartId] = useState('');
  if (services.loading || parts.loading) return <Loading />;
  if (services.error || parts.error)
    return (
      <Problem
        message={services.error || parts.error}
        retry={() => {
          services.reload();
          parts.reload();
        }}
      />
    );
  function add(kind: 'service' | 'part') {
    if (kind === 'service') {
      const item = services.data?.find((s) => s.id === Number(serviceId));
      if (item && !serviceRows.some((s) => s.itemId === item.id))
        setServices([...serviceRows, { itemId: item.id, quantity: 1, price: item.base_price }]);
      setServiceId('');
    } else {
      const item = parts.data?.find((p) => p.id === Number(partId));
      if (item && !partRows.some((p) => p.itemId === item.id))
        setParts([...partRows, { itemId: item.id, quantity: 1, price: item.unit_price }]);
      setPartId('');
    }
  }
  function rows(kind: 'service' | 'part', values: Line[], setRows: (items: Line[]) => void) {
    return values.map((row) => {
      const item =
        kind === 'service'
          ? services.data?.find((s) => s.id === row.itemId)
          : parts.data?.find((p) => p.id === row.itemId);
      const update = (key: 'quantity' | 'price', value: number | string) =>
        setRows(values.map((r) => (r.itemId === row.itemId ? { ...r, [key]: value } : r)));
      return (
        <div className="editor-row" key={row.itemId}>
          <span>
            <strong>
              {item?.name ||
                estimate?.[kind === 'service' ? 'services' : 'parts'].find(
                  (r) =>
                    (kind === 'service'
                      ? (r as Estimate['services'][0]).service_id
                      : (r as Estimate['parts'][0]).part_id) === row.itemId,
                )?.name_snapshot ||
                'Позиция скрыта'}
            </strong>
            {kind === 'part' && item && (
              <small>Свободно: {(item as Part).available_quantity} шт.</small>
            )}
          </span>
          <Field label="Кол-во">
            <input
              type="number"
              aria-label={`Количество ${item?.name || ''}`}
              min={1}
              max={1000000}
              step={1}
              required
              value={row.quantity || ''}
              onChange={(e) => update('quantity', Number(e.target.value))}
            />
          </Field>
          <Field label="Цена, ₽">
            <input
              type="number"
              aria-label={`Цена ${item?.name || ''}`}
              min={0}
              step="0.01"
              max={9999999999.99}
              required
              value={row.price}
              onChange={(e) => update('price', e.target.value)}
            />
          </Field>
          <button
            type="button"
            className="icon-button danger-text"
            aria-label={`Убрать ${item?.name || 'позицию'}`}
            onClick={() => setRows(values.filter((r) => r.itemId !== row.itemId))}
          >
            <Trash2 size={17} />
          </button>
        </div>
      );
    });
  }
  // Integer kopecks keep the preview consistent with the server's Decimal calculation.
  const total =
    [...serviceRows, ...partRows].reduce(
      (sum, r) => sum + Math.round(Number(r.price) * 100) * r.quantity,
      0,
    ) / 100;
  return (
    <Form
      submitLabel="Сохранить смету"
      onCancel={onCancel}
      onSubmit={async () => {
        if (!serviceRows.length && !partRows.length)
          throw new Error('Добавьте хотя бы одну работу или запчасть');
        if (total <= 0) throw new Error('Итоговая сумма должна быть больше нуля');
        await onSave({
          services: serviceRows.map((r) => ({
            service_id: r.itemId,
            quantity: r.quantity,
            unit_price: r.price,
          })),
          parts: partRows.map((r) => ({
            part_id: r.itemId,
            quantity: r.quantity,
            unit_price: r.price,
          })),
        });
      }}
    >
      <div className="estimate-edit-section">
        <h3>Работы</h3>
        <div className="add-line">
          <select
            aria-label="Добавить услугу"
            value={serviceId}
            onChange={(e) => setServiceId(e.target.value)}
          >
            <option value="">Выберите услугу</option>
            {services.data
              ?.filter((s) => !serviceRows.some((r) => r.itemId === s.id))
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} · {money(s.base_price)}
                </option>
              ))}
          </select>
          <Button
            type="button"
            variant="secondary"
            disabled={!serviceId}
            onClick={() => add('service')}
            aria-label="Добавить работу"
          >
            <Plus size={18} />
          </Button>
        </div>
        {rows('service', serviceRows, setServices)}
      </div>
      <div className="estimate-edit-section">
        <h3>Запчасти</h3>
        <div className="add-line">
          <select
            aria-label="Добавить запчасть"
            value={partId}
            onChange={(e) => setPartId(e.target.value)}
          >
            <option value="">Выберите запчасть</option>
            {parts.data
              ?.filter((p) => !partRows.some((r) => r.itemId === p.id))
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} · свободно {p.available_quantity}
                </option>
              ))}
          </select>
          <Button
            type="button"
            variant="secondary"
            disabled={!partId}
            onClick={() => add('part')}
            aria-label="Добавить деталь"
          >
            <Plus size={18} />
          </Button>
        </div>
        {rows('part', partRows, setParts)}
      </div>
      <div className="estimate-total">
        <span>Итого по смете</span>
        <strong>{money(total)}</strong>
      </div>
      <p className="muted small">
        Состав и стоимость сохраняются в версии сметы. Запчасти резервируются после согласования
        клиентом.
      </p>
    </Form>
  );
}
