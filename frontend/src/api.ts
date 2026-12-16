export const TOKEN_KEY = 'autoservice.token';

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

const fields: Record<string, string> = {
  email: 'Email',
  password: 'Пароль',
  full_name: 'Имя',
  phone: 'Телефон',
  vin: 'VIN',
  registration_number: 'Госномер',
  mileage: 'Пробег',
  release_year: 'Год выпуска',
  complaint: 'Описание неисправности',
  preferred_date: 'Желаемая дата',
  reason: 'Причина',
  diagnosis: 'Диагноз',
  quantity: 'Количество',
  unit_price: 'Цена',
  result_note: 'Результат',
  name: 'Название',
  sku: 'Артикул',
  base_price: 'Стоимость',
  category: 'Категория',
};

function errorText(detail: unknown): string {
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) {
    return detail
      .map((item) => {
        const location = Array.isArray(item.loc)
          ? item.loc.filter((s: string) => s !== 'body')
          : [];
        const field = fields[location.at(-1)] || 'Данные формы';
        const msg = String(item.msg || 'Проверьте значение');
        return msg.startsWith('Value error, ')
          ? msg.slice(13)
          : `${field}: проверьте правильность заполнения`;
      })
      .join('. ');
  }
  return 'Не удалось выполнить действие. Повторите попытку';
}

async function request(path: string, options: RequestInit = {}): Promise<Response> {
  const token = sessionStorage.getItem(TOKEN_KEY);
  const headers = new Headers(options.headers);
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (options.body && !(options.body instanceof FormData))
    headers.set('Content-Type', 'application/json');
  const signal = options.signal
    ? AbortSignal.any([options.signal, AbortSignal.timeout(20000)])
    : AbortSignal.timeout(20000);
  let response: Response;
  try {
    response = await fetch(`/api${path}`, { ...options, headers, signal });
  } catch (error) {
    if (options.signal?.aborted) throw error;
    throw new ApiError(0, 'Нет связи с сервером. Проверьте подключение и повторите попытку');
  }
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    if (response.status === 401 && token && path !== '/auth/login') {
      window.dispatchEvent(new Event('session-expired'));
    }
    throw new ApiError(response.status, errorText(body.detail));
  }
  return response;
}

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await request(path, options);
  return response.status === 204 ? (undefined as T) : response.json();
}
export async function apiBlob(path: string, signal?: AbortSignal) {
  return (await request(path, { signal })).blob();
}

export const send = <T>(path: string, method: string, body?: unknown) =>
  api<T>(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });

export async function allPages<T>(path: string, signal?: AbortSignal): Promise<T[]> {
  const results: T[] = [];
  for (let offset = 0; ; offset += 100) {
    const rows = await api<T[]>(
      `${path}${path.includes('?') ? '&' : '?'}limit=100&offset=${offset}`,
      { signal },
    );
    results.push(...rows);
    if (rows.length < 100) return results;
  }
}
