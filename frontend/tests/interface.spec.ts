import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { resolve } from 'node:path';

const password = 'DemoAuto2026!';

async function login(page: Page, email: string, pass = password) {
  if (page.url().startsWith('http')) await page.evaluate(() => sessionStorage.clear());
  await page.goto('/login');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Пароль', { exact: true }).fill(pass);
  await page.getByRole('button', { name: 'Войти в аккаунт', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.locator('.stats-grid')).toBeVisible();
}

async function open(page: Page, path: string, title: string) {
  await page.goto(path);
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
  await expect(page.locator('.loading')).toHaveCount(0);
}

async function confirm(page: Page, label: string) {
  await page.getByRole('dialog').getByRole('button', { name: label, exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}

test('public services: search, empty state and price sorting', async ({ page }) => {
  await page.goto('/services');
  await expect(page.locator('.service-card')).toHaveCount(10);
  await page.getByLabel('Сортировка услуг').selectOption('price');
  await expect(page.locator('.service-card').first()).toContainText('Замена воздушного фильтра');
  await page.getByLabel('Поиск услуги').fill('несуществующая услуга');
  await expect(page.getByRole('heading', { name: 'Услуги не найдены' })).toBeVisible();
  await page.getByRole('button', { name: 'Сбросить фильтры' }).click();
  await expect(page.locator('.service-card')).toHaveCount(10);
  await noOverflow(page);
});

test('login errors, password visibility and protected sections', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email', { exact: true }).fill('customer@example.com');
  await page.getByLabel('Пароль', { exact: true }).fill('wrong-password');
  await page.getByRole('button', { name: 'Показать пароль' }).click();
  await expect(page.getByLabel('Пароль', { exact: true })).toHaveAttribute('type', 'text');
  await page.getByRole('button', { name: 'Войти в аккаунт', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Неверный email или пароль');
  await page.getByLabel('Пароль', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Войти в аккаунт', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto('/stock');
  await expect(page.getByRole('heading', { name: 'Раздел недоступен' })).toBeVisible();
  await noOverflow(page);
});

test('registration, vehicle, full repair cycle and printable work order', async ({
  page,
}, testInfo) => {
  const email = `customer-${testInfo.project.name}-${Date.now()}@example.com`;
  const customerPassword = 'BrowserTest2026!';
  const complaint = `Стук при движении — ${testInfo.project.name}`;
  await page.goto('/register');
  await page.getByLabel('Имя и фамилия', { exact: true }).fill('Никита Смирнов');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Телефон · необязательно', { exact: true }).fill('+7 900 123-45-67');
  await page.locator('input[name="password"]').fill(customerPassword);
  await page.getByRole('button', { name: 'Создать аккаунт', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await open(page, '/vehicles', 'Мой гараж');
  await page.getByRole('button', { name: 'Добавить автомобиль', exact: true }).first().click();
  let modal = page.getByRole('dialog');
  await modal.getByLabel('Марка', { exact: true }).fill('Skoda');
  await modal.getByLabel('Модель', { exact: true }).fill('Octavia');
  await modal.getByLabel('Госномер', { exact: true }).fill('А777ВС77');
  await modal.getByLabel('Год выпуска', { exact: true }).fill('2020');
  await modal.getByLabel('Пробег, км', { exact: true }).fill('10000');
  await confirm(page, 'Сохранить');
  await expect(page.getByRole('heading', { name: 'Skoda Octavia' })).toBeVisible();
  await page.getByRole('link', { name: 'На обслуживание' }).click();
  modal = page.getByRole('dialog');
  await modal.getByLabel('Что случилось?', { exact: false }).fill(complaint);
  await confirm(page, 'Отправить заявку');
  await expect(page).toHaveURL(/\/orders\/\d+$/);
  const orderPath = new URL(page.url()).pathname;
  await expect(page.getByRole('heading', { name: 'Заявка отправлена' })).toBeVisible();
  await page.getByRole('button', { name: 'Добавить фото', exact: true }).click();
  await page
    .getByRole('dialog')
    .getByLabel('Изображение', { exact: false })
    .setInputFiles(resolve('tests/fixtures/inspection.png'));
  await confirm(page, 'Загрузить фото');
  await expect(
    page.getByRole('img', { name: 'Фото осмотра автомобиля', exact: true }),
  ).toBeVisible();

  await login(page, 'advisor@example.com');
  await page.goto(orderPath);
  await page.getByRole('button', { name: 'Принять автомобиль', exact: true }).click();
  await confirm(page, 'Принять автомобиль');
  await page.getByRole('button', { name: 'Назначить механика', exact: true }).click();
  await page
    .getByRole('dialog')
    .getByLabel('Механик', { exact: true })
    .selectOption({ label: 'Дмитрий Орлов' });
  await confirm(page, 'Назначить механика');

  await login(page, 'mechanic@example.com');
  await page.goto(orderPath);
  await page.getByRole('button', { name: 'Начать диагностику', exact: true }).click();
  await confirm(page, 'Начать диагностику');
  await page.getByRole('button', { name: 'Внести диагноз', exact: true }).click();
  await page
    .getByRole('dialog')
    .getByLabel('Диагноз и рекомендации', { exact: true })
    .fill('Необходима замена масла и масляного фильтра.');
  await confirm(page, 'Сохранить');

  await login(page, 'advisor@example.com');
  await page.goto(orderPath);
  await page.getByRole('button', { name: 'Подготовить смету', exact: true }).click();
  const serviceSelect = page.getByLabel('Добавить услугу', { exact: true });
  await serviceSelect.selectOption(
    (await serviceSelect
      .locator('option')
      .filter({ hasText: 'Замена моторного масла' })
      .getAttribute('value')) as string,
  );
  await page.getByRole('button', { name: 'Добавить работу', exact: true }).click();
  const filter = page.getByLabel('Добавить запчасть', { exact: true });
  const option = filter.locator('option').filter({ hasText: 'Фильтр масляный' });
  await filter.selectOption((await option.getAttribute('value')) as string);
  await page.getByRole('button', { name: 'Добавить деталь', exact: true }).click();
  await confirm(page, 'Сохранить смету');
  await page.getByRole('button', { name: 'На согласование', exact: true }).click();
  await confirm(page, 'Отправить на согласование');

  await login(page, email, customerPassword);
  await page.goto(orderPath);
  await page.getByRole('button', { name: 'Согласовать смету', exact: true }).click();
  await confirm(page, 'Согласовать смету');
  await expect(
    page.getByRole('heading', { name: 'Стоимость согласована', exact: true }),
  ).toBeVisible();

  await login(page, 'mechanic@example.com');
  await page.goto(orderPath);
  await page.getByRole('button', { name: 'Начать ремонт', exact: true }).click();
  await confirm(page, 'Начать ремонт');
  await expect(page.getByRole('button', { name: 'Готов к выдаче', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Начать', exact: true }).click();
  await confirm(page, 'Начать работу');
  await page.getByRole('button', { name: 'Завершить', exact: true }).click();
  await page
    .getByRole('dialog')
    .getByLabel('Результат выполнения', { exact: true })
    .fill('Масло и фильтр заменены, работа двигателя проверена.');
  await confirm(page, 'Работа выполнена');
  await page.getByRole('button', { name: 'Готов к выдаче', exact: true }).click();
  await confirm(page, 'Готов к выдаче');

  await login(page, 'advisor@example.com');
  await page.goto(orderPath);
  await page.getByRole('button', { name: 'Учесть оплату', exact: true }).click();
  await confirm(page, 'Подтвердить оплату');
  await page.getByRole('button', { name: 'Выдать автомобиль', exact: true }).click();
  await confirm(page, 'Выдать автомобиль');
  await expect(page.getByRole('heading', { name: 'Обслуживание завершено' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Оплата получена' })).toBeVisible();
  await expect(page.locator('.payment-receipt')).toContainText('1 650');
  await page.evaluate(() => {
    window.print = () => {
      document.documentElement.dataset.printed = 'yes';
    };
  });
  await page.getByRole('button', { name: 'Печать', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-printed', 'yes');
  await expect(page.locator('.print-sheet')).toContainText('Никита Смирнов');
  await noOverflow(page);
});

test('stock receipt, correction, journal and service catalog editing', async ({
  page,
}, testInfo) => {
  await login(page, 'admin@example.com');
  await open(page, '/stock', 'Склад запчастей');
  await page.getByRole('button', { name: 'Добавить запчасть', exact: true }).click();
  let modal = page.getByRole('dialog');
  const partName = `Фильтр тестового комплекта ${testInfo.project.name}`;
  await modal.getByLabel('Название', { exact: true }).fill(partName);
  await modal
    .getByLabel('Артикул', { exact: true })
    .fill(`E2E-${testInfo.project.name}-${Date.now()}`);
  await modal.getByLabel('Цена, ₽', { exact: true }).fill('750');
  await confirm(page, 'Сохранить');
  await page.getByLabel('Поиск запчастей').fill(partName);
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await page.getByRole('button', { name: `Изменить остаток ${partName}`, exact: true }).click();
  modal = page.getByRole('dialog');
  await modal.getByLabel('Количество поступивших деталей', { exact: true }).fill('5');
  await modal.getByLabel('Основание', { exact: true }).fill('Поступление на склад');
  await confirm(page, 'Провести движение');
  await expect(page.locator('tbody tr')).toContainText('5');
  await page.getByRole('button', { name: `Изменить остаток ${partName}`, exact: true }).click();
  modal = page.getByRole('dialog');
  await modal.getByLabel('Операция').selectOption('adjustment');
  await modal.getByLabel('Изменение количества', { exact: false }).fill('-1');
  await modal.getByLabel('Основание').fill('Корректировка после пересчёта');
  await confirm(page, 'Провести движение');
  await expect(page.locator('tbody tr .available-count')).toHaveText('4');
  await page.getByRole('button', { name: 'Журнал движений', exact: true }).click();
  await expect(
    page.getByRole('row').filter({ hasText: partName }).filter({ hasText: 'Корректировка после пересчёта' }),
  ).toBeVisible();
  await open(page, '/catalog', 'Справочник услуг');
  await page.getByRole('button', { name: 'Добавить услугу', exact: true }).click();
  modal = page.getByRole('dialog');
  const serviceName = `Проверка рулевого управления ${testInfo.project.name}`;
  await modal.getByLabel('Название услуги', { exact: true }).fill(serviceName);
  await modal.getByLabel('Категория', { exact: true }).fill('Диагностика');
  await modal.getByLabel('Базовая стоимость, ₽', { exact: true }).fill('1900');
  await modal.getByLabel('Длительность, мин', { exact: true }).fill('50');
  await confirm(page, 'Сохранить');
  await page.getByRole('button', { name: `Изменить ${serviceName}`, exact: true }).click();
  await page.getByRole('dialog').getByLabel('Базовая стоимость, ₽', { exact: true }).fill('2100');
  await confirm(page, 'Сохранить');
  await expect(page.getByRole('row').filter({ hasText: serviceName })).toContainText('2 100');
  await page.getByRole('button', { name: `Архивировать ${serviceName}`, exact: true }).click();
  await confirm(page, 'В архив');
  await expect(page.getByRole('row').filter({ hasText: serviceName })).toHaveCount(0);
  await noOverflow(page);
});

test('employee creation and access settings', async ({ page }, testInfo) => {
  await login(page, 'admin@example.com');
  await open(page, '/team', 'Пользователи');
  await page.getByRole('button', { name: 'Добавить сотрудника' }).click();
  const modal = page.getByRole('dialog');
  const name = `Андрей Михайлов ${testInfo.project.name}`;
  await modal.getByLabel('Имя и фамилия', { exact: true }).fill(name);
  await modal.getByLabel('Email', { exact: true }).fill(`mechanic-${Date.now()}@example.com`);
  await modal.getByLabel('Начальный пароль', { exact: false }).fill('EmployeePass2026!');
  await confirm(page, 'Сохранить');
  await page.getByRole('button', { name: `Изменить пользователя ${name}`, exact: true }).click();
  await page.getByRole('dialog').getByLabel('Доступ к аккаунту активен').uncheck();
  await confirm(page, 'Сохранить');
  await expect(page.getByRole('row').filter({ hasText: name })).toContainText('Отключён');
  await noOverflow(page);
});

test('loading, network error recovery and expired session', async ({ page }) => {
  await login(page, 'customer@example.com');
  await page.route('**/api/orders?*', (route) =>
    route.fulfill({ status: 503, json: { detail: 'Сервис временно недоступен' } }),
  );
  await page.goto('/orders');
  await expect(page.getByRole('alert')).toContainText('Сервис временно недоступен');
  await page.unroute('**/api/orders?*');
  await page.getByRole('button', { name: 'Повторить', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(
    page.getByRole('heading', { name: 'Пока нет обращений', exact: true }),
  ).toBeVisible();
  await page.route('**/api/orders?*', (route) =>
    route.fulfill({ status: 401, json: { detail: 'Войдите в аккаунт' } }),
  );
  await page.getByRole('button', { name: 'Обновить', exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByText('Сессия истекла. Войдите снова', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem('autoservice.token'))).toBeNull();
});

test('reports, mobile navigation and closing a form with Escape', async ({ page }, testInfo) => {
  await login(page, 'admin@example.com');
  await open(page, '/reports', 'Отчёты');
  await expect(page.getByRole('heading', { name: 'Запчасти с низким остатком' })).toBeVisible();
  await page.getByLabel('Начало периода', { exact: true }).fill('2020-01-01');
  await page.getByLabel('Конец периода', { exact: true }).fill('2020-01-31');
  await page.getByRole('button', { name: 'Показать отчёт', exact: true }).click();
  await expect(page.locator('.stats-grid')).toBeVisible();
  await expect(page.locator('.stat-card').first()).toContainText('0,00');
  if (testInfo.project.name === 'mobile') {
    await page.getByRole('button', { name: 'Открыть меню', exact: true }).click();
    await page.getByRole('link', { name: 'Склад запчастей', exact: true }).click();
    await expect(page).toHaveURL(/\/stock$/);
    await expect(page.locator('.sidebar-open')).toHaveCount(0);
  } else await page.goto('/stock');
  await page.getByRole('button', { name: 'Добавить запчасть', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await noOverflow(page);
});
