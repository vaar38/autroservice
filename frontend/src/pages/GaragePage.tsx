import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, CarFront, Gauge, MoreHorizontal, Plus } from 'lucide-react';
import { send } from '../api';
import { useResource } from '../hooks';
import { formNumber, formText, number } from '../format';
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
import type { Vehicle } from '../types';

export default function GaragePage() {
  const [includeHidden, setIncludeHidden] = useState(false);
  const resource = useResource<Vehicle[]>(`/vehicles?include_inactive=${includeHidden}`, true);
  const [editing, setEditing] = useState<Vehicle | 'new' | null>(null);
  const [hiding, setHiding] = useState<Vehicle | null>(null);
  const toast = useToast();
  return (
    <>
      <PageHeading
        eyebrow="АВТОМОБИЛИ КЛИЕНТА"
        title="Мой гараж"
        description="Добавляйте автомобили и храните их историю обслуживания."
        action={
          <Button onClick={() => setEditing('new')}>
            <Plus size={18} />
            Добавить автомобиль
          </Button>
        }
      />
      <div className="section-caption">
        <span>{resource.data?.length || 0} автомобилей</span>
        <label className="check-label">
          <input
            type="checkbox"
            checked={includeHidden}
            onChange={(e) => setIncludeHidden(e.target.checked)}
          />
          Показать архив
        </label>
      </div>
      {resource.loading ? (
        <Loading />
      ) : resource.error ? (
        <Problem message={resource.error} retry={resource.reload} />
      ) : resource.data?.length ? (
        <div className="vehicles-grid">
          {resource.data.map((vehicle) => (
            <article
              className={`vehicle-card ${!vehicle.is_active ? 'is-archived' : ''}`}
              key={vehicle.id}
            >
              <div className="vehicle-illustration">
                <CarFront size={75} strokeWidth={1} />
                <span>{vehicle.release_year}</span>
              </div>
              <div className="vehicle-card-body">
                <div className="section-caption">
                  <span className="license-plate">{vehicle.registration_number}</span>
                  {!vehicle.is_active && <span className="tag">Архив</span>}
                  <Button
                    variant="ghost"
                    onClick={() => setEditing(vehicle)}
                    aria-label={`Изменить ${vehicle.brand} ${vehicle.model}`}
                  >
                    <MoreHorizontal size={20} />
                  </Button>
                </div>
                <h2>
                  {vehicle.brand} {vehicle.model}
                </h2>
                <p className="vehicle-mileage">
                  <Gauge size={17} />
                  {number(vehicle.mileage)} км
                </p>
                <dl className="vehicle-details">
                  <div>
                    <dt>VIN</dt>
                    <dd>{vehicle.vin || 'Не указан'}</dd>
                  </div>
                </dl>
                <div className="vehicle-actions">
                  {vehicle.is_active && (
                    <>
                      <Link className="button secondary" to={`/orders?new=1&vehicle=${vehicle.id}`}>
                        На обслуживание
                        <ArrowUpRight size={17} />
                      </Link>
                      <button className="text-button muted" onClick={() => setHiding(vehicle)}>
                        В архив
                      </button>
                    </>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <Empty
          title="Пока нет автомобилей"
          text="Добавьте свой первый автомобиль, чтобы записать его на обслуживание."
          action={
            <Button onClick={() => setEditing('new')}>
              <Plus size={17} />
              Добавить автомобиль
            </Button>
          }
        />
      )}
      {editing && (
        <VehicleModal
          vehicle={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            resource.reload();
            toast('Автомобиль сохранён');
          }}
        />
      )}
      {hiding && (
        <Confirm
          title="Убрать автомобиль в архив?"
          text="История обслуживания сохранится. Автомобиль с незавершённым заказом архивировать нельзя."
          label="В архив"
          onClose={() => setHiding(null)}
          onConfirm={async () => {
            await send(`/vehicles/${hiding.id}`, 'DELETE', { updated_at: hiding.updated_at });
            setHiding(null);
            resource.reload();
            toast('Автомобиль перемещён в архив');
          }}
        />
      )}
    </>
  );
}

function VehicleModal({
  vehicle,
  onClose,
  onSaved,
}: {
  vehicle: Vehicle | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  return (
    <Modal
      title={vehicle ? 'Карточка автомобиля' : 'Новый автомобиль'}
      description="Основные данные для записи и истории обслуживания."
      onClose={onClose}
    >
      <Form
        onCancel={onClose}
        onSubmit={async (data) => {
          await send(
            vehicle ? `/vehicles/${vehicle.id}` : '/vehicles',
            vehicle ? 'PATCH' : 'POST',
            {
              brand: formText(data, 'brand'),
              model: formText(data, 'model'),
              vin: formText(data, 'vin') || null,
              registration_number: formText(data, 'registration_number'),
              release_year: formNumber(data, 'release_year'),
              mileage: formNumber(data, 'mileage'),
              ...(vehicle ? { updated_at: vehicle.updated_at } : {}),
            },
          );
          onSaved();
        }}
      >
        <div className="form-grid">
          <Field label="Марка">
            <input
              name="brand"
              defaultValue={vehicle?.brand}
              required
              maxLength={100}
              placeholder="Kia"
              autoFocus
            />
          </Field>
          <Field label="Модель">
            <input
              name="model"
              defaultValue={vehicle?.model}
              required
              maxLength={100}
              placeholder="Rio"
            />
          </Field>
          <Field label="Госномер">
            <input
              name="registration_number"
              defaultValue={vehicle?.registration_number}
              required
              maxLength={16}
              placeholder="А123ВС77"
            />
          </Field>
          <Field label="Год выпуска">
            <input
              name="release_year"
              type="number"
              min={1886}
              max={new Date().getFullYear() + 1}
              defaultValue={vehicle?.release_year}
              required
              placeholder="2018"
            />
          </Field>
          <Field label="Пробег, км" hint={vehicle ? 'Пробег не может уменьшаться' : undefined}>
            <input
              name="mileage"
              type="number"
              min={vehicle?.mileage || 0}
              max={10000000}
              defaultValue={vehicle?.mileage ?? 0}
              required
            />
          </Field>
          <Field label="VIN · необязательно" hint="17 латинских букв и цифр">
            <input
              name="vin"
              defaultValue={vehicle?.vin || ''}
              maxLength={17}
              minLength={17}
              placeholder="Без I, O и Q"
            />
          </Field>
        </div>
      </Form>
    </Modal>
  );
}
