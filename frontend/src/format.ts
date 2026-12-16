import type { OrderStatus, Role } from './types';

export const roles: Record<Role, string> = {
  customer: 'Клиент',
  advisor: 'Приёмщик',
  mechanic: 'Механик',
  admin: 'Администратор',
};
export const statuses: Record<OrderStatus, string> = {
  requested: 'Новая заявка',
  rejected: 'Отклонён',
  new: 'Принят',
  diagnosing: 'Диагностика',
  awaiting_approval: 'На согласовании',
  approved: 'Согласован',
  in_progress: 'В ремонте',
  ready: 'Готов к выдаче',
  completed: 'Выдан',
  cancelled: 'Отменён',
};
export const estimateStatuses: Record<string, string> = {
  draft: 'Черновик',
  sent: 'Ожидает решения',
  approved: 'Согласована',
  rejected: 'Отклонена',
  superseded: 'Архив',
};
export const stockStatuses: Record<string, string> = {
  not_reserved: 'Без резерва',
  reserved: 'В резерве',
  consumed: 'Списано',
  released: 'Резерв снят',
};
export const money = (value: string | number) =>
  new Intl.NumberFormat('ru-RU', {
    style: 'currency',
    currency: 'RUB',
    maximumFractionDigits: 2,
  }).format(Number(value));
export const number = (value: number) => new Intl.NumberFormat('ru-RU').format(value);
export const date = (value: string | null | undefined, full = false) =>
  value
    ? new Intl.DateTimeFormat('ru-RU', {
        day: 'numeric',
        month: full ? 'long' : 'short',
        year: 'numeric',
        ...(full ? ({ hour: '2-digit', minute: '2-digit' } as const) : {}),
      }).format(new Date(value.length === 10 ? value + 'T12:00:00' : value))
    : 'Не указана';
export const initials = (name: string) =>
  name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();
export const closed = new Set<OrderStatus>(['completed', 'cancelled', 'rejected']);
export const beforeRepair = new Set<OrderStatus>([
  'requested',
  'new',
  'diagnosing',
  'awaiting_approval',
  'approved',
]);
export const formText = (data: FormData, key: string) => String(data.get(key) || '').trim();
export const formNumber = (data: FormData, key: string) => Number(data.get(key));
export const today = () => new Date().toLocaleDateString('en-CA');
