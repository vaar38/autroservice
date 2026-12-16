import {
  Children,
  cloneElement,
  createContext,
  isValidElement,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import type { FormEvent, ReactElement, ReactNode } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleDashed,
  LoaderCircle,
  RefreshCw,
  X,
} from 'lucide-react';
import { statuses } from '../format';
import type { OrderStatus } from '../types';

export function Button({
  children,
  variant = 'primary',
  className = '',
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
}) {
  return (
    <button className={`button ${variant} ${className}`} {...props}>
      {children}
    </button>
  );
}
export function Badge({ status }: { status: OrderStatus }) {
  return (
    <span className={`badge status-${status}`}>
      <span />
      {statuses[status]}
    </span>
  );
}
export function PageHeading({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="page-heading">
      <div>
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h1>{title}</h1>
        {description && <p className="muted">{description}</p>}
      </div>
      {action && <div className="heading-action">{action}</div>}
    </div>
  );
}
export function Loading({ label = 'Загружаем данные…' }: { label?: string }) {
  return (
    <div className="loading" role="status">
      <LoaderCircle className="spin" size={24} />
      <span>{label}</span>
    </div>
  );
}
export function Problem({ message, retry }: { message: string; retry?: () => void }) {
  return (
    <div className="problem" role="alert">
      <AlertCircle size={21} />
      <div>
        <strong>Не удалось загрузить данные</strong>
        <p>{message}</p>
      </div>
      {retry && (
        <Button variant="secondary" onClick={retry}>
          <RefreshCw size={16} />
          Повторить
        </Button>
      )}
    </div>
  );
}
export function Empty({
  title,
  text,
  action,
}: {
  title: string;
  text?: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <div className="empty-icon">
        <CircleDashed size={30} />
      </div>
      <h3>{title}</h3>
      {text && <p>{text}</p>}
      {action}
    </div>
  );
}
export function Modal({
  title,
  description,
  children,
  onClose,
  wide = false,
}: {
  title: string;
  description?: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useRef(`modal-${Math.random().toString(36).slice(2)}`);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={`modal ${wide ? 'modal-wide' : ''}`}
      aria-labelledby={titleId.current}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          const r = event.currentTarget.getBoundingClientRect();
          if (
            event.clientX < r.left ||
            event.clientX > r.right ||
            event.clientY < r.top ||
            event.clientY > r.bottom
          )
            onClose();
        }
      }}
    >
      <div className="modal-header">
        <div>
          <h2 id={titleId.current}>{title}</h2>
          {description && <p className="muted">{description}</p>}
        </div>
        <button type="button" className="icon-button" onClick={onClose} aria-label="Закрыть окно">
          <X size={20} />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export function Form({
  children,
  onSubmit,
  submitLabel = 'Сохранить',
  onCancel,
  danger = false,
  onConflict,
}: {
  children: ReactNode;
  onSubmit: (data: FormData) => Promise<void>;
  submitLabel?: string;
  onCancel?: () => void;
  danger?: boolean;
  onConflict?: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      await onSubmit(data);
    } catch (err) {
      const e = err as Error & { status?: number };
      setError(e.message);
      if (e.status === 409) onConflict?.();
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="form">
      <fieldset disabled={busy}>{children}</fieldset>
      {error && (
        <div role="alert" className="form-error">
          <AlertCircle size={17} />
          {error}
        </div>
      )}
      <div className="form-actions">
        {onCancel && (
          <Button type="button" variant="secondary" disabled={busy} onClick={onCancel}>
            Отмена
          </Button>
        )}
        <Button type="submit" variant={danger ? 'danger' : 'primary'} disabled={busy}>
          {busy && <LoaderCircle size={17} className="spin" />}
          {busy ? 'Сохраняем…' : submitLabel}
          {!busy && !danger && <ArrowRight size={17} />}
        </Button>
      </div>
    </form>
  );
}
export function Field({
  label,
  hint,
  children,
  className = '',
}: {
  label: string;
  hint?: string;
  children: ReactNode;
  className?: string;
}) {
  const id = useId();
  const labelId = `${id}-label`;
  const hintId = `${id}-hint`;
  function associate(node: ReactNode): ReactNode {
    if (!isValidElement(node)) return node;
    const element = node as ReactElement<Record<string, unknown>>;
    if (
      typeof element.type === 'string' &&
      ['input', 'textarea', 'select'].includes(element.type)
    ) {
      return cloneElement(element, {
        id: element.props.id || id,
        ...(!element.props['aria-label'] ? { 'aria-labelledby': labelId } : {}),
        ...(hint ? { 'aria-describedby': hintId } : {}),
      });
    }
    return element.props.children
      ? cloneElement(element, {}, Children.map(element.props.children as ReactNode, associate))
      : element;
  }
  return (
    <div className={`field ${className}`}>
      <label className="field-label" id={labelId} htmlFor={id}>
        {label}
      </label>
      {Children.map(children, associate)}
      {hint && <small id={hintId}>{hint}</small>}
    </div>
  );
}
export function Confirm({
  title,
  text,
  reason = false,
  label = 'Подтвердить',
  danger = false,
  onConfirm,
  onClose,
}: {
  title: string;
  text: string;
  reason?: boolean;
  label?: string;
  danger?: boolean;
  onConfirm: (data: FormData) => Promise<void>;
  onClose: () => void;
}) {
  return (
    <Modal title={title} onClose={onClose}>
      <Form submitLabel={label} danger={danger} onCancel={onClose} onSubmit={onConfirm}>
        <p className="confirm-text">{text}</p>
        {reason && (
          <Field label="Причина">
            <textarea name="reason" required maxLength={5000} rows={3} autoFocus />
          </Field>
        )}
      </Form>
    </Modal>
  );
}
export function Pagination({
  offset,
  size,
  count,
  onChange,
}: {
  offset: number;
  size: number;
  count: number;
  onChange: (offset: number) => void;
}) {
  if (!offset && count < size) return null;
  return (
    <div className="pagination">
      <span>{count ? `${offset + 1}–${offset + count}` : 'Больше записей нет'}</span>
      <div>
        <Button
          variant="secondary"
          disabled={offset === 0}
          onClick={() => onChange(Math.max(0, offset - size))}
        >
          <ChevronLeft size={17} />
          Назад
        </Button>
        <Button variant="secondary" disabled={count < size} onClick={() => onChange(offset + size)}>
          Далее
          <ChevronRight size={17} />
        </Button>
      </div>
    </div>
  );
}
export function BackLink({
  children = 'Назад',
  onClick,
}: {
  children?: ReactNode;
  onClick: () => void;
}) {
  return (
    <button className="back-link" onClick={onClick}>
      <ArrowLeft size={16} />
      {children}
    </button>
  );
}

const ToastContext = createContext<(text: string) => void>(() => {});
export function ToastProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  function toast(text: string) {
    setMessage(text);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setMessage(''), 4500);
  }
  return (
    <ToastContext.Provider value={toast}>
      {children}
      {message && (
        <div className="toast" role="status">
          <span>
            <Check size={18} />
          </span>
          {message}
          <button
            className="icon-button"
            aria-label="Скрыть уведомление"
            onClick={() => setMessage('')}
          >
            <X size={16} />
          </button>
        </div>
      )}
    </ToastContext.Provider>
  );
}
export const useToast = () => useContext(ToastContext);
