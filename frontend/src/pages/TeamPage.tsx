import { useState } from 'react';
import { Pencil, Plus } from 'lucide-react';
import { send } from '../api';
import { useResource } from '../hooks';
import { formText, initials, roles } from '../format';
import {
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
import type { User } from '../types';

export default function TeamPage() {
  const [role, setRole] = useState('');
  const [offset, setOffset] = useState(0);
  const resource = useResource<User[]>(
    `/admin/users?limit=20&offset=${offset}${role ? `&role=${role}` : ''}`,
  );
  const [editing, setEditing] = useState<User | 'new' | null>(null);
  const toast = useToast();
  return (
    <>
      <PageHeading
        eyebrow="КОМАНДА И КЛИЕНТЫ"
        title="Пользователи"
        description="Учётные записи, роли и доступ к работе сервиса."
        action={
          <Button onClick={() => setEditing('new')}>
            <Plus size={18} />
            Добавить сотрудника
          </Button>
        }
      />
      <div className="filters">
        <select
          aria-label="Фильтр пользователей по роли"
          value={role}
          onChange={(e) => {
            setRole(e.target.value);
            setOffset(0);
          }}
        >
          <option value="">Все роли</option>
          {Object.entries(roles).map(([key, title]) => (
            <option key={key} value={key}>
              {title}
            </option>
          ))}
        </select>
        <Button variant="secondary" onClick={resource.reload}>
          Обновить
        </Button>
      </div>
      {resource.loading ? (
        <Loading />
      ) : resource.error ? (
        <Problem message={resource.error} retry={resource.reload} />
      ) : resource.data?.length ? (
        <div className="panel table-panel">
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Пользователь</th>
                  <th>Контакты</th>
                  <th>Роль</th>
                  <th>Доступ</th>
                  <th aria-label="Действия" />
                </tr>
              </thead>
              <tbody>
                {resource.data.map((user) => (
                  <tr key={user.id}>
                    <td>
                      <div className="user-cell">
                        <span className="avatar">{initials(user.full_name)}</span>
                        <strong>{user.full_name}</strong>
                      </div>
                    </td>
                    <td>
                      {user.email}
                      <small className="cell-note">{user.phone || 'Телефон не указан'}</small>
                    </td>
                    <td>
                      <span className="tag">{roles[user.role]}</span>
                    </td>
                    <td>
                      <span className={user.is_active ? 'positive-text' : 'muted'}>
                        {user.is_active ? 'Активен' : 'Отключён'}
                      </span>
                    </td>
                    <td>
                      <button
                        className="icon-button"
                        onClick={() => setEditing(user)}
                        aria-label={`Изменить пользователя ${user.full_name}`}
                      >
                        <Pencil size={17} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <Empty
          title="Пользователи не найдены"
          text="Выберите другую роль или добавьте сотрудника."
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
      {editing && (
        <UserModal
          user={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            resource.reload();
            toast('Учётная запись сохранена');
          }}
        />
      )}
    </>
  );
}

function UserModal({
  user,
  onClose,
  onSaved,
}: {
  user: User | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  return (
    <Modal
      title={user ? 'Учётная запись' : 'Новый сотрудник'}
      description="Роль определяет доступные разделы и действия."
      onClose={onClose}
    >
      <Form
        onCancel={onClose}
        onSubmit={async (data) => {
          const body = {
            full_name: formText(data, 'full_name'),
            phone: formText(data, 'phone') || null,
            role: formText(data, 'role'),
          };
          await send(
            user ? `/admin/users/${user.id}` : '/admin/users',
            user ? 'PATCH' : 'POST',
            user
              ? { ...body, updated_at: user.updated_at, is_active: data.get('is_active') === 'on' }
              : { ...body, email: formText(data, 'email'), password: String(data.get('password')) },
          );
          onSaved();
        }}
      >
        <Field label="Имя и фамилия">
          <input
            name="full_name"
            required
            maxLength={200}
            defaultValue={user?.full_name}
            autoFocus
            autoComplete="off"
          />
        </Field>
        {!user && (
          <>
            <Field label="Email">
              <input name="email" type="email" required maxLength={255} autoComplete="off" />
            </Field>
            <Field label="Начальный пароль" hint="От 8 до 128 символов">
              <input
                name="password"
                type="password"
                required
                minLength={8}
                maxLength={128}
                autoComplete="new-password"
              />
            </Field>
          </>
        )}
        <Field label="Телефон · необязательно">
          <input name="phone" type="tel" maxLength={32} defaultValue={user?.phone || ''} />
        </Field>
        <Field label="Роль">
          <select name="role" defaultValue={user?.role || 'mechanic'}>
            {Object.entries(roles)
              .filter(([key]) => user || key !== 'customer')
              .map(([key, label]) => (
                <option value={key} key={key}>
                  {label}
                </option>
              ))}
          </select>
        </Field>
        {user && (
          <>
            <label className="check-label">
              <input name="is_active" type="checkbox" defaultChecked={user.is_active} />
              Доступ к аккаунту активен
            </label>
            <p className="notice">
              Нельзя отключить свою учётную запись или сотрудника с незавершёнными заказами.
            </p>
          </>
        )}
      </Form>
    </Modal>
  );
}
