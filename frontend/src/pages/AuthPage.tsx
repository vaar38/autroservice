import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, Eye, EyeOff, ListChecks, LockKeyhole, ShieldCheck } from 'lucide-react';
import { useAuth } from '../auth';
import { send } from '../api';
import { Brand } from '../components/Layout';
import { CarDrawing } from '../components/CarDrawing';
import { Field, Form } from '../components/ui';
import { formText } from '../format';

export default function AuthPage({ register = false }: { register?: boolean }) {
  const { login, message } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [visible, setVisible] = useState(false);
  return (
    <div className="auth-page">
      <section className="auth-intro">
        <Brand light />
        <div>
          <span className="eyebrow">ВАШ АВТОМОБИЛЬ. ВАШ СПОКОЙНЫЙ ДЕНЬ.</span>
          <h1>
            Обслуживание,
            <br />в котором
            <br />
            <em>всё понятно.</em>
          </h1>
          <p>
            Согласуйте стоимость, следите за ремонтом
            <br className="desktop-only" /> и храните историю автомобиля в одном месте.
          </p>
          <CarDrawing />
        </div>
        <div className="auth-promises">
          <span>
            <ListChecks size={18} />
            Прозрачная смета
          </span>
          <span>
            <ShieldCheck size={18} />
            История обслуживания
          </span>
        </div>
      </section>
      <section className="auth-form-side">
        <Link to="/services" className="back-link">
          <ArrowLeft size={16} />К услугам сервиса
        </Link>
        <div className="auth-card">
          <span className="auth-lock">
            <LockKeyhole size={23} />
          </span>
          <p className="eyebrow">ЛИЧНЫЙ КАБИНЕТ</p>
          <h2>{register ? 'Давайте знакомиться' : 'С возвращением'}</h2>
          <p className="muted">
            {register
              ? 'Создайте аккаунт, чтобы добавить автомобиль и оставить заявку.'
              : 'Войдите, чтобы продолжить работу с автосервисом.'}
          </p>
          {message && !register && <div className="notice">{message}</div>}
          <Form
            key={register ? 'register' : 'login'}
            submitLabel={register ? 'Создать аккаунт' : 'Войти в аккаунт'}
            onSubmit={async (data) => {
              const email = formText(data, 'email');
              const password = String(data.get('password'));
              if (register)
                await send('/auth/register', 'POST', {
                  email,
                  password,
                  full_name: formText(data, 'full_name'),
                  phone: formText(data, 'phone') || null,
                });
              await login(email, password);
              const from = (location.state as { from?: string } | null)?.from;
              navigate(
                from?.startsWith('/') &&
                  !from.startsWith('//') &&
                  !['/login', '/register'].includes(from)
                  ? from
                  : '/dashboard',
                { replace: true },
              );
            }}
          >
            {register && (
              <Field label="Имя и фамилия">
                <input
                  name="full_name"
                  placeholder="Иван Петров"
                  autoComplete="name"
                  required
                  maxLength={200}
                />
              </Field>
            )}
            <Field label="Email">
              <input
                name="email"
                type="email"
                placeholder="you@example.com"
                autoComplete="email"
                required
                maxLength={255}
              />
            </Field>
            {register && (
              <Field label="Телефон · необязательно">
                <input
                  name="phone"
                  type="tel"
                  placeholder="+7 900 000-00-00"
                  autoComplete="tel"
                  maxLength={32}
                />
              </Field>
            )}
            <Field label="Пароль" hint={register ? 'От 8 до 128 символов' : undefined}>
              <div className="password-field">
                <input
                  name="password"
                  type={visible ? 'text' : 'password'}
                  placeholder="Введите пароль"
                  autoComplete={register ? 'new-password' : 'current-password'}
                  minLength={register ? 8 : 1}
                  maxLength={128}
                  required
                />
                <button
                  className="icon-button"
                  type="button"
                  aria-label={visible ? 'Скрыть пароль' : 'Показать пароль'}
                  onClick={() => setVisible(!visible)}
                >
                  {visible ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </Field>
          </Form>
          <p className="auth-switch">
            {register ? 'Уже есть аккаунт?' : 'Первый раз у нас?'}{' '}
            <Link to={register ? '/login' : '/register'} state={location.state}>
              {register ? 'Войти' : 'Создать аккаунт'}
            </Link>
          </p>
        </div>
        <p className="auth-bottom">Автосервис · Личный кабинет клиента и сотрудников</p>
      </section>
    </div>
  );
}
