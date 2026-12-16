import { useState } from 'react';
import { Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { send } from '../api';
import { useResource } from '../hooks';
import { formNumber, formText, money } from '../format';
import {
  Button,
  Confirm,
  Empty,
  Field,
  Form,
  Loading,
  Modal,
  PageHeading,
  Problem,
  useToast,
} from '../components/ui';
import type { Service } from '../types';

export default function CatalogPage() {
  const resource = useResource<Service[]>('/admin/services', true);
  const [q, setQ] = useState('');
  const [hidden, setHidden] = useState(false);
  const [editing, setEditing] = useState<Service | 'new' | null>(null);
  const [hiding, setHiding] = useState<Service | null>(null);
  const toast = useToast();
  const filtered =
    resource.data?.filter(
      (s) =>
        (hidden || s.is_active) &&
        `${s.name} ${s.category}`.toLowerCase().includes(q.toLowerCase()),
    ) || [];
  return (
    <>
      <PageHeading
        eyebrow="ПРАЙС-ЛИСТ СЕРВИСА"
        title="Справочник услуг"
        description="Базовые цены и длительность работ для подготовки смет."
        action={
          <Button onClick={() => setEditing('new')}>
            <Plus size={18} />
            Добавить услугу
          </Button>
        }
      />
      <div className="filters">
        <label className="search-box">
          <Search size={18} />
          <input
            aria-label="Поиск в справочнике услуг"
            placeholder="Название или категория"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </label>
        <label className="check-label">
          <input type="checkbox" checked={hidden} onChange={(e) => setHidden(e.target.checked)} />
          Включая архив
        </label>
        <Button variant="secondary" onClick={resource.reload}>
          Обновить
        </Button>
      </div>
      {resource.loading ? (
        <Loading />
      ) : resource.error ? (
        <Problem message={resource.error} retry={resource.reload} />
      ) : filtered.length ? (
        <div className="panel table-panel">
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Услуга</th>
                  <th>Категория</th>
                  <th className="align-right">Время</th>
                  <th className="align-right">Стоимость</th>
                  <th>Статус</th>
                  <th aria-label="Действия" />
                </tr>
              </thead>
              <tbody>
                {filtered.map((service) => (
                  <tr key={service.id}>
                    <td>
                      <strong>{service.name}</strong>
                      {service.description && (
                        <small className="cell-note">{service.description}</small>
                      )}
                    </td>
                    <td>{service.category}</td>
                    <td className="align-right nowrap">{service.duration_minutes} мин</td>
                    <td className="align-right nowrap">{money(service.base_price)}</td>
                    <td>
                      <span className={`tag ${service.is_active ? 'positive-tag' : ''}`}>
                        {service.is_active ? 'Активна' : 'Архив'}
                      </span>
                    </td>
                    <td>
                      <div className="table-actions">
                        <button
                          className="icon-button"
                          onClick={() => setEditing(service)}
                          aria-label={`Изменить ${service.name}`}
                        >
                          <Pencil size={17} />
                        </button>
                        {service.is_active && (
                          <button
                            className="icon-button danger-text"
                            onClick={() => setHiding(service)}
                            aria-label={`Архивировать ${service.name}`}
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
      ) : (
        <Empty title="Услуги не найдены" text="Измените фильтры или добавьте новую услугу." />
      )}
      {editing && (
        <ServiceModal
          service={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            resource.reload();
            toast('Услуга сохранена');
          }}
        />
      )}
      {hiding && (
        <Confirm
          title="Убрать услугу в архив?"
          text="Отправленные сметы сохранят прежние названия и цены. Услуга станет недоступна для новых смет."
          label="В архив"
          onClose={() => setHiding(null)}
          onConfirm={async () => {
            await send(`/admin/services/${hiding.id}`, 'DELETE', { updated_at: hiding.updated_at });
            setHiding(null);
            resource.reload();
            toast('Услуга перемещена в архив');
          }}
        />
      )}
    </>
  );
}
function ServiceModal({
  service,
  onClose,
  onSaved,
}: {
  service: Service | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  return (
    <Modal title={service ? 'Изменить услугу' : 'Новая услуга'} onClose={onClose}>
      <Form
        onCancel={onClose}
        onSubmit={async (data) => {
          await send(
            service ? `/admin/services/${service.id}` : '/admin/services',
            service ? 'PATCH' : 'POST',
            {
              name: formText(data, 'name'),
              category: formText(data, 'category'),
              description: formText(data, 'description') || null,
              base_price: formText(data, 'base_price'),
              duration_minutes: formNumber(data, 'duration_minutes'),
              is_active: data.get('is_active') === 'on',
              ...(service ? { updated_at: service.updated_at } : {}),
            },
          );
          onSaved();
        }}
      >
        <Field label="Название услуги">
          <input name="name" defaultValue={service?.name} required maxLength={200} autoFocus />
        </Field>
        <Field label="Категория">
          <input
            name="category"
            defaultValue={service?.category}
            required
            maxLength={100}
            placeholder="Техническое обслуживание"
          />
        </Field>
        <Field label="Описание · необязательно">
          <textarea
            name="description"
            defaultValue={service?.description || ''}
            maxLength={5000}
            rows={3}
          />
        </Field>
        <div className="form-grid">
          <Field label="Базовая стоимость, ₽">
            <input
              name="base_price"
              type="number"
              min={0}
              step="0.01"
              max={9999999999.99}
              required
              defaultValue={service?.base_price}
            />
          </Field>
          <Field label="Длительность, мин">
            <input
              name="duration_minutes"
              type="number"
              min={1}
              max={100000}
              step={1}
              required
              defaultValue={service?.duration_minutes}
            />
          </Field>
        </div>
        <label className="check-label">
          <input name="is_active" type="checkbox" defaultChecked={service?.is_active ?? true} />
          Доступна для новых смет
        </label>
      </Form>
    </Modal>
  );
}
