import { Mail, Phone, ShieldCheck, UserRound } from 'lucide-react';
import { useAuth } from '../auth';
import { date, initials, roles } from '../format';
import { PageHeading } from '../components/ui';

export default function ProfilePage() {
  const { user } = useAuth();
  return (
    <>
      <PageHeading
        eyebrow="МОЯ УЧЁТНАЯ ЗАПИСЬ"
        title="Мой профиль"
        description="Контактные данные и доступ к автосервису."
      />
      <section className="panel profile-panel">
        <div className="profile-top">
          <span className="profile-avatar">{initials(user!.full_name)}</span>
          <div>
            <h2>{user!.full_name}</h2>
            <span className="tag positive-tag">{roles[user!.role]}</span>
          </div>
        </div>
        <dl className="profile-details">
          <div>
            <dt>
              <Mail size={18} />
              Email
            </dt>
            <dd>{user!.email}</dd>
          </div>
          <div>
            <dt>
              <Phone size={18} />
              Телефон
            </dt>
            <dd>{user!.phone || 'Не указан'}</dd>
          </div>
          <div>
            <dt>
              <UserRound size={18} />
              Дата регистрации
            </dt>
            <dd>{date(user!.created_at)}</dd>
          </div>
          <div>
            <dt>
              <ShieldCheck size={18} />
              Доступ
            </dt>
            <dd>{user!.is_active ? 'Аккаунт активен' : 'Отключён'}</dd>
          </div>
        </dl>
      </section>
    </>
  );
}
