import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Boxes, History, PackagePlus, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { send } from '../api';
import { useDebounce, useResource } from '../hooks';
import { date, formNumber, formText, money, number } from '../format';
import {
  Button,
  Confirm,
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
import type { Movement, Part } from '../types';

export default function StockPage() {
  const [params] = useSearchParams();
  const [tab, setTab] = useState('stock');
  const [q, setQ] = useState('');
  const debounced = useDebounce(q);
  const [offset, setOffset] = useState(0);
  const [low, setLow] = useState(params.get('low') === '1');
  const [hidden, setHidden] = useState(false);
  const [editing, setEditing] = useState<Part | 'new' | null>(null);
  const [moving, setMoving] = useState<Part | null>(null);
  const [hiding, setHiding] = useState<Part | null>(null);
  const [partFilter, setPartFilter] = useState('');
  const parts = useResource<Part[]>(
    tab === 'stock'
      ? `/staff/parts?limit=20&offset=${offset}&q=${encodeURIComponent(debounced)}&low_stock=${low}&include_inactive=${hidden}`
      : null,
  );
  const movements = useResource<Movement[]>(
    tab === 'movements'
      ? `/admin/stock-movements?limit=20&offset=${offset}${partFilter ? `&part_id=${partFilter}` : ''}`
      : null,
  );
  const lookup = useResource<Part[]>(
    tab === 'movements' ? '/staff/parts?include_inactive=true' : null,
    true,
  );
  const toast = useToast();
  function reload() {
    parts.reload();
    movements.reload();
    lookup.reload();
  }
  const loading = tab === 'stock' ? parts.loading : movements.loading || lookup.loading;
  const error = tab === 'stock' ? parts.error : movements.error || lookup.error;
  return (
    <>
      <PageHeading
        eyebrow="ЗАПЧАСТИ И ДВИЖЕНИЯ"
        title="Склад запчастей"
        description="Физический остаток, резервы и свободные детали для новых заказов."
        action={
          <Button onClick={() => setEditing('new')}>
            <Plus size={18} />
            Добавить запчасть
          </Button>
        }
      />
      <div className="order-tabs">
        <button
          className={tab === 'stock' ? 'active' : ''}
          onClick={() => {
            setTab('stock');
            setOffset(0);
          }}
        >
          <Boxes size={17} />
          Остатки
        </button>
        <button
          className={tab === 'movements' ? 'active' : ''}
          onClick={() => {
            setTab('movements');
            setOffset(0);
          }}
        >
          <History size={17} />
          Журнал движений
        </button>
      </div>
      {tab === 'stock' ? (
        <div className="filters">
          <label className="search-box">
            <Search size={18} />
            <input
              placeholder="Название или артикул"
              aria-label="Поиск запчастей"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setOffset(0);
              }}
            />
          </label>
          <label className="check-label">
            <input
              type="checkbox"
              checked={low}
              onChange={(e) => {
                setLow(e.target.checked);
                setOffset(0);
              }}
            />
            Ниже минимума
          </label>
          <label className="check-label">
            <input
              type="checkbox"
              checked={hidden}
              onChange={(e) => {
                setHidden(e.target.checked);
                setOffset(0);
              }}
            />
            Включая архив
          </label>
          <Button variant="secondary" onClick={reload}>
            Обновить
          </Button>
        </div>
      ) : (
        <div className="filters">
          <select
            aria-label="Фильтр журнала по запчасти"
            value={partFilter}
            onChange={(e) => {
              setPartFilter(e.target.value);
              setOffset(0);
            }}
          >
            <option value="">Все запчасти</option>
            {lookup.data?.map((p) => (
              <option value={p.id} key={p.id}>
                {p.name} · {p.sku}
              </option>
            ))}
          </select>
          <Button variant="secondary" onClick={reload}>
            Обновить
          </Button>
        </div>
      )}
      {loading ? (
        <Loading />
      ) : error ? (
        <Problem message={error} retry={reload} />
      ) : tab === 'stock' ? (
        parts.data?.length ? (
          <>
            <div className="stock-explainer">
              <span>
                <i className="legend-dot teal-dot" />
                Физический — на складе
              </span>
              <span>
                <i className="legend-dot amber-dot" />
                Резерв — согласован клиентом
              </span>
              <span>
                <i className="legend-dot green-dot" />
                Свободный — доступен для новых заказов
              </span>
            </div>
            <div className="panel table-panel">
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Запчасть / артикул</th>
                      <th className="align-right">Цена</th>
                      <th className="align-right">На складе</th>
                      <th className="align-right">Резерв</th>
                      <th className="align-right">Свободно</th>
                      <th aria-label="Действия" />
                    </tr>
                  </thead>
                  <tbody>
                    {parts.data.map((part) => (
                      <tr key={part.id} className={!part.is_active ? 'is-archived' : ''}>
                        <td>
                          <strong>{part.name}</strong>
                          <small className="cell-note">
                            {part.sku}
                            {part.manufacturer ? ` · ${part.manufacturer}` : ''}
                            {!part.is_active && ' · Архив'}
                          </small>
                        </td>
                        <td className="align-right nowrap">{money(part.unit_price)}</td>
                        <td className="align-right">{number(part.stock_quantity)}</td>
                        <td className="align-right">
                          <span className={part.reserved_quantity ? 'reserved-count' : 'muted'}>
                            {part.reserved_quantity}
                          </span>
                        </td>
                        <td className="align-right">
                          <span
                            className={
                              part.available_quantity <= part.minimum_stock
                                ? 'low-count'
                                : 'available-count'
                            }
                          >
                            {part.available_quantity}
                          </span>
                          <small className="cell-note">мин. {part.minimum_stock}</small>
                        </td>
                        <td>
                          <div className="table-actions">
                            <button
                              className="icon-button"
                              title="Приход или корректировка"
                              aria-label={`Изменить остаток ${part.name}`}
                              onClick={() => setMoving(part)}
                            >
                              <PackagePlus size={18} />
                            </button>
                            <button
                              className="icon-button"
                              title="Изменить карточку"
                              aria-label={`Изменить ${part.name}`}
                              onClick={() => setEditing(part)}
                            >
                              <Pencil size={17} />
                            </button>
                            {part.is_active && (
                              <button
                                className="icon-button danger-text"
                                title="В архив"
                                aria-label={`Архивировать ${part.name}`}
                                onClick={() => setHiding(part)}
                              >
                                <Trash2 size={17} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        ) : (
          <Empty title="Запчасти не найдены" text="Измените фильтры или добавьте новую позицию." />
        )
      ) : movements.data?.length ? (
        <div className="panel table-panel">
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Дата</th>
                  <th>Запчасть</th>
                  <th>Операция</th>
                  <th className="align-right">Количество</th>
                  <th>Основание</th>
                </tr>
              </thead>
              <tbody>
                {movements.data.map((movement) => (
                  <tr key={movement.id}>
                    <td className="nowrap">{date(movement.created_at, true)}</td>
                    <td>
                      {lookup.data?.find((p) => p.id === movement.part_id)?.name || 'Запчасть'}
                    </td>
                    <td>
                      <span className={`tag ${movement.quantity_delta > 0 ? 'positive-tag' : ''}`}>
                        {
                          (
                            {
                              receipt: 'Приход',
                              adjustment: 'Корректировка',
                              consume: 'Списание на ремонт',
                            } as Record<string, string>
                          )[movement.reason]
                        }
                      </span>
                    </td>
                    <td
                      className={`align-right ${movement.quantity_delta > 0 ? 'positive-text' : ''}`}
                    >
                      <strong>
                        {movement.quantity_delta > 0 ? '+' : ''}
                        {movement.quantity_delta}
                      </strong>
                    </td>
                    <td>
                      {movement.comment}
                      {movement.work_order_id && (
                        <small className="cell-note">Заказ-наряд №{movement.work_order_id}</small>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <Empty
          title="Движений пока нет"
          text="Приход, корректировки и списания на ремонт появятся в журнале."
        />
      )}
      {!loading && !error && (
        <Pagination
          offset={offset}
          size={20}
          count={(tab === 'stock' ? parts.data : movements.data)?.length || 0}
          onChange={setOffset}
        />
      )}
      {editing && (
        <PartModal
          part={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            reload();
            toast('Карточка запчасти сохранена');
          }}
        />
      )}
      {moving && (
        <StockModal
          part={moving}
          onClose={() => setMoving(null)}
          onSaved={() => {
            setMoving(null);
            reload();
            toast('Складское движение сохранено');
          }}
        />
      )}
      {hiding && (
        <Confirm
          title="Убрать запчасть в архив?"
          text="Она исчезнет из выбора для новых смет. История сохранится. Деталь с активным резервом архивировать нельзя."
          label="В архив"
          onClose={() => setHiding(null)}
          onConfirm={async () => {
            await send(`/admin/parts/${hiding.id}`, 'DELETE', { updated_at: hiding.updated_at });
            setHiding(null);
            reload();
            toast('Запчасть перемещена в архив');
          }}
        />
      )}
    </>
  );
}

function PartModal({
  part,
  onClose,
  onSaved,
}: {
  part: Part | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  return (
    <Modal title={part ? 'Карточка запчасти' : 'Новая запчасть'} onClose={onClose}>
      <Form
        onCancel={onClose}
        onSubmit={async (data) => {
          await send(part ? `/admin/parts/${part.id}` : '/admin/parts', part ? 'PATCH' : 'POST', {
            sku: formText(data, 'sku'),
            name: formText(data, 'name'),
            manufacturer: formText(data, 'manufacturer') || null,
            unit_price: formText(data, 'unit_price'),
            minimum_stock: formNumber(data, 'minimum_stock'),
            is_active: data.get('is_active') === 'on',
            ...(part ? { updated_at: part.updated_at } : {}),
          });
          onSaved();
        }}
      >
        <Field label="Название">
          <input name="name" defaultValue={part?.name} required maxLength={200} autoFocus />
        </Field>
        <div className="form-grid">
          <Field label="Артикул">
            <input name="sku" defaultValue={part?.sku} required maxLength={64} />
          </Field>
          <Field label="Производитель · необязательно">
            <input name="manufacturer" defaultValue={part?.manufacturer || ''} maxLength={100} />
          </Field>
          <Field label="Цена, ₽">
            <input
              name="unit_price"
              type="number"
              min="0"
              max={9999999999.99}
              step="0.01"
              defaultValue={part?.unit_price}
              required
            />
          </Field>
          <Field label="Минимальный остаток">
            <input
              name="minimum_stock"
              type="number"
              min="0"
              max={1000000}
              step="1"
              defaultValue={part?.minimum_stock || 0}
              required
            />
          </Field>
        </div>
        <label className="check-label">
          <input name="is_active" type="checkbox" defaultChecked={part?.is_active ?? true} />
          Доступна для новых смет
        </label>
        <p className="notice">
          Физический остаток изменяется через приход или корректировку, чтобы сохранить журнал
          движений.
        </p>
      </Form>
    </Modal>
  );
}

function StockModal({
  part,
  onClose,
  onSaved,
}: {
  part: Part;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [reason, setReason] = useState('receipt');
  return (
    <Modal title="Складское движение" description={`${part.name} · ${part.sku}`} onClose={onClose}>
      <Form
        submitLabel="Провести движение"
        onCancel={onClose}
        onSubmit={async (data) => {
          await send(`/admin/parts/${part.id}/movements`, 'POST', {
            updated_at: part.updated_at,
            quantity_delta: formNumber(data, 'quantity_delta'),
            reason,
            comment: formText(data, 'comment'),
          });
          onSaved();
        }}
      >
        <div className="stock-balance">
          <span>
            На складе <strong>{part.stock_quantity}</strong>
          </span>
          <span>
            В резерве <strong>{part.reserved_quantity}</strong>
          </span>
          <span>
            Свободно <strong>{part.available_quantity}</strong>
          </span>
        </div>
        <Field label="Операция">
          <select value={reason} onChange={(e) => setReason(e.target.value)}>
            <option value="receipt">Приход</option>
            <option value="adjustment">Корректировка</option>
          </select>
        </Field>
        <Field
          label={reason === 'receipt' ? 'Количество поступивших деталей' : 'Изменение количества'}
          hint={
            reason === 'adjustment'
              ? 'Для уменьшения введите отрицательное число, например −2.'
              : undefined
          }
        >
          <input
            name="quantity_delta"
            type="number"
            min={reason === 'receipt' ? 1 : -1000000}
            max={1000000}
            step={1}
            required
            autoFocus
          />
        </Field>
        <Field label="Основание">
          <textarea
            name="comment"
            required
            maxLength={5000}
            rows={3}
            placeholder="Например: поступление по накладной №15"
          />
        </Field>
      </Form>
    </Modal>
  );
}
