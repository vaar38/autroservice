import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Clock3, Search, ShieldCheck, Wrench } from 'lucide-react';
import { useAuth } from '../auth';
import { useResource } from '../hooks';
import { money } from '../format';
import { Brand } from '../components/Layout';
import { CarDrawing } from '../components/CarDrawing';
import { Empty, Loading, PageHeading, Problem } from '../components/ui';
import type { Service } from '../types';

export default function ServicesPage() {
  const { user } = useAuth();
  const resource = useResource<Service[]>('/services', true);
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [sort, setSort] = useState('name');
  const categories = [...new Set(resource.data?.map((s) => s.category) || [])].sort();
  const filtered = useMemo(
    () =>
      (resource.data || [])
        .filter(
          (s) =>
            (!category || s.category === category) &&
            s.name.toLowerCase().includes(q.toLowerCase()),
        )
        .sort((a, b) =>
          sort === 'price'
            ? Number(a.base_price) - Number(b.base_price)
            : sort === 'price-desc'
              ? Number(b.base_price) - Number(a.base_price)
              : a.name.localeCompare(b.name, 'ru'),
        ),
    [resource.data, category, q, sort],
  );
  const body = (
    <>
      <PageHeading
        eyebrow="БЕЗ ЛИШНИХ НЕОЖИДАННОСТЕЙ"
        title="Услуги и цены"
        description="Базовая стоимость работ. Точную смету согласуем с вами после диагностики."
      />
      <div className="filters">
        <label className="search-box">
          <Search size={18} />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Найти услугу"
            aria-label="Поиск услуги"
          />
        </label>
        <select
          aria-label="Категория услуг"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        >
          <option value="">Все категории</option>
          {categories.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <select
          aria-label="Сортировка услуг"
          value={sort}
          onChange={(e) => setSort(e.target.value)}
        >
          <option value="name">По названию</option>
          <option value="price">Сначала дешевле</option>
          <option value="price-desc">Сначала дороже</option>
        </select>
      </div>
      {resource.loading ? (
        <Loading />
      ) : resource.error ? (
        <Problem message={resource.error} retry={resource.reload} />
      ) : filtered.length ? (
        <>
          <div className="section-caption">
            <span>{filtered.length} услуг</span>
            <span>Стоимость указана без запчастей</span>
          </div>
          <div className="services-grid">
            {filtered.map((service) => (
              <article className="service-card" key={service.id}>
                <div className="service-card-top">
                  <span className="service-icon">
                    <Wrench size={20} />
                  </span>
                  <span className="category-label">{service.category}</span>
                </div>
                <h3>{service.name}</h3>
                {service.description && <p>{service.description}</p>}
                <div className="service-card-bottom">
                  <strong>{money(service.base_price)}</strong>
                  <span>
                    <Clock3 size={15} />
                    {service.duration_minutes} мин
                  </span>
                </div>
              </article>
            ))}
          </div>
        </>
      ) : (
        <Empty
          title="Услуги не найдены"
          text="Попробуйте другое название или категорию."
          action={
            <button
              className="button secondary"
              onClick={() => {
                setQ('');
                setCategory('');
              }}
            >
              Сбросить фильтры
            </button>
          }
        />
      )}
    </>
  );
  if (user) return body;
  return (
    <div className="public-page">
      <header className="public-header">
        <Brand />
        <nav>
          <a href="#services">Услуги и цены</a>
          <Link className="button secondary" to="/login">
            Личный кабинет
            <ArrowRight size={17} />
          </Link>
        </nav>
      </header>
      <main>
        <section className="public-hero">
          <div>
            <span className="eyebrow">ОТ ПЕРВОЙ ЗАЯВКИ ДО ГОТОВОГО АВТОМОБИЛЯ</span>
            <h1>
              Хороший сервис
              <br />
              начинается
              <br />с <em>ясности.</em>
            </h1>
            <p>
              Диагностика, понятная смета и ремонт с вашего согласия.
              <br />
              Следите за каждым этапом в личном кабинете.
            </p>
            <Link className="button primary" to="/register">
              Записать автомобиль
              <ArrowRight size={18} />
            </Link>
            <span className="hero-note">
              <ShieldCheck size={17} />
              Сначала согласование. Затем работа.
            </span>
          </div>
          <div className="public-visual">
            <span className="visual-tag">ВНИМАНИЕ К КАЖДОЙ ДЕТАЛИ</span>
            <CarDrawing />
            <div className="visual-process">
              <span>
                <b>01</b>Диагностика
              </span>
              <i />
              <span>
                <b>02</b>Смета
              </span>
              <i />
              <span>
                <b>03</b>Ремонт
              </span>
            </div>
          </div>
        </section>
        <section className="public-services" id="services">
          {body}
        </section>
        <section className="public-cta">
          <div>
            <p className="eyebrow">ВЛАДЕТЬ АВТОМОБИЛЕМ — ПРОЩЕ</p>
            <h2>
              Вся история обслуживания
              <br />
              всегда под рукой.
            </h2>
          </div>
          <Link to="/register" className="button primary">
            Создать личный кабинет
            <ArrowRight size={18} />
          </Link>
        </section>
      </main>
      <footer className="public-footer">
        <Brand />
        <span>От заявки до выдачи. Понятно на каждом этапе.</span>
      </footer>
    </div>
  );
}
