import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChefHat, CheckCircle2, Clock3, RefreshCw, Volume2, VolumeX,
  LogOut, MapPin, Phone, BellRing, Search, PackageCheck,
  CookingPot, ClipboardList, Timer, UserRound,
  Utensils, CalendarClock
} from 'lucide-react';

type KitchenOrder = {
  id: number;
  orderNumber: number | null;
  status: string;
  customerName: string;
  customerPhone: string;
  address: string;
  notes?: string;
  items: Array<{ name: string; quantity: number; lineTotal: number }>;
  total: number;
  createdAt: string;
};

type Summary = { recentOrders: KitchenOrder[] };

const money = (n: number) =>
  new Intl.NumberFormat('ar-YE').format(n) + ' ر.ي';

const activeStatuses = ['received', 'preparing', 'ready'];

const statusInfo: Record<string, {
  label: string;
  color: string;
  background: string;
}> = {
  received: {
    label: 'طلب جديد',
    color: '#c2410c',
    background: '#fff7ed',
  },
  preparing: {
    label: 'قيد التجهيز',
    color: '#1d4ed8',
    background: '#eff6ff',
  },
  ready: {
    label: 'جاهز للتسليم',
    color: '#15803d',
    background: '#f0fdf4',
  },
};

const filters = [
  { value: 'all', label: 'كل الطلبات', icon: ClipboardList },
  { value: 'received', label: 'طلبات جديدة', icon: BellRing },
  { value: 'preparing', label: 'قيد التجهيز', icon: CookingPot },
  { value: 'ready', label: 'جاهزة', icon: PackageCheck },
];

function orderAge(date: string) {
  const minutes = Math.max(
    0,
    Math.floor((Date.now() - new Date(date).getTime()) / 60000)
  );

  if (minutes < 1) return 'وصل الآن';
  if (minutes < 60) return `منذ ${minutes} دقيقة`;

  const hours = Math.floor(minutes / 60);
  const remaining = minutes % 60;

  return remaining
    ? `منذ ${hours} ساعة و${remaining} دقيقة`
    : `منذ ${hours} ساعة`;
}

export default function KitchenPage() {
  const [token, setToken] = useState(
    () => sessionStorage.getItem('aboud-kitchen-token') || ''
  );
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [orders, setOrders] = useState<KitchenOrder[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [sound, setSound] = useState(false);
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [updating, setUpdating] = useState<number | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [clock, setClock] = useState(Date.now());

  const seen = useRef<Set<number>>(new Set());
  const audio = useRef<AudioContext | null>(null);

  const beep = useCallback(() => {
    if (!sound) return;

    try {
      const AudioCtor =
        window.AudioContext || (window as any).webkitAudioContext;

      if (!AudioCtor) return;

      audio.current ??= new AudioCtor();

      if (audio.current.state === 'suspended') {
        void audio.current.resume();
      }

      const ctx = audio.current;

      [0, 0.22].forEach(delay => {
        const oscillator = ctx.createOscillator();
        const gain = ctx.createGain();

        oscillator.type = 'sine';
        oscillator.frequency.value = 880;

        gain.gain.setValueAtTime(0.0001, ctx.currentTime + delay);
        gain.gain.exponentialRampToValueAtTime(
          0.18,
          ctx.currentTime + delay + 0.02
        );
        gain.gain.exponentialRampToValueAtTime(
          0.0001,
          ctx.currentTime + delay + 0.16
        );

        oscillator.connect(gain);
        gain.connect(ctx.destination);

        oscillator.start(ctx.currentTime + delay);
        oscillator.stop(ctx.currentTime + delay + 0.18);
      });
    } catch {
      // الصوت اختياري
    }
  }, [sound]);

  const load = useCallback(async (secret = token, initial = false) => {
    if (!secret) return;

    setLoading(true);
    setError('');

    try {
      const response = await fetch('/api/kitchen/orders', {
        headers: {
          Authorization: `Bearer ${secret}`,
        },
        cache: 'no-store',
      });

      if (response.status === 401 || response.status === 403) {
        sessionStorage.removeItem('aboud-kitchen-token');
        setToken('');
        setOrders([]);
        throw new Error('انتهت صلاحية الدخول أو لا تملك صلاحية المطبخ');
      }

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || 'تعذر تحميل الطلبات');
      }

      const list = (result as Summary).recentOrders || [];

      const fresh = list.filter(
        order =>
          order.status === 'received' &&
          !seen.current.has(order.id)
      );

      if (!initial && fresh.length) {
        beep();

        if (
          'Notification' in window &&
          Notification.permission === 'granted'
        ) {
          new Notification('طلب جديد - عبود بروستر', {
            body: `وصل ${fresh.length} طلب جديد إلى المطبخ`,
          });
        }
      }

      list.forEach(order => seen.current.add(order.id));

      setOrders(
        list.filter(order => activeStatuses.includes(order.status))
      );

      sessionStorage.setItem('aboud-kitchen-token', secret);
      setLastUpdated(new Date());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'حدث خطأ');
    } finally {
      setLoading(false);
    }
  }, [token, beep]);

  useEffect(() => {
    if (token) void load(token, true);
  }, [token, load]);

  useEffect(() => {
    if (!token) return;

    const timer = window.setInterval(
      () => void load(token),
      8000
    );

    return () => window.clearInterval(timer);
  }, [token, load]);

  useEffect(() => {
    const timer = window.setInterval(
      () => setClock(Date.now()),
      30000
    );

    return () => window.clearInterval(timer);
  }, []);

  async function updateStatus(id: number, status: string) {
    if (status !== 'preparing' && status !== 'ready') {
      setError('لا تملك صلاحية تنفيذ هذا الإجراء');
      return;
    }

    setUpdating(id);
    setError('');

    try {
      const response = await fetch(
        `/api/admin/orders/${id}/status`,
        {
          method: 'PATCH',
          headers: {
            'content-type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ status }),
        }
      );

      const result = await response.json();

      if (response.status === 401 || response.status === 403) {
        sessionStorage.removeItem('aboud-kitchen-token');
        setToken('');
        setOrders([]);
        throw new Error('ليس لديك صلاحية لتنفيذ هذا الإجراء');
      }

      if (!response.ok) {
        throw new Error(result.error || 'تعذر تحديث الطلب');
      }

      await load(token);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'حدث خطأ');
    } finally {
      setUpdating(null);
    }
  }

  const counts = useMemo(() => ({
    all: orders.length,
    received: orders.filter(o => o.status === 'received').length,
    preparing: orders.filter(o => o.status === 'preparing').length,
    ready: orders.filter(o => o.status === 'ready').length,
  }), [orders]);

  const visible = useMemo(() => {
    const query = search.trim().toLowerCase();

    return orders.filter(order => {
      const matchesFilter =
        filter === 'all' || order.status === filter;

      const matchesSearch =
        !query ||
        String(order.orderNumber ?? order.id).includes(query) ||
        (order.customerName || '').toLowerCase().includes(query) ||
        (order.customerPhone || '').includes(query);

      return matchesFilter && matchesSearch;
    });
  }, [orders, filter, search]);

  if (!token) {
    return (
      <main className="kitchen-login" dir="rtl">
        <form
          className="admin-login-card"
          onSubmit={async e => {
            e.preventDefault();
            setLoading(true);
            setError('');

            try {
              const response = await fetch('/api/staff/login', {
                method: 'POST',
                headers: {
                  'content-type': 'application/json',
                },
                body: JSON.stringify({ username, password }),
              });

              const result = await response.json();

              if (!response.ok) {
                throw new Error(result.error || 'بيانات الدخول غير صحيحة');
              }

              if (
                result.employee?.role !== 'kitchen' ||
                !result.token
              ) {
                throw new Error('هذا الحساب ليس حساب مطبخ');
              }

              sessionStorage.setItem(
                'aboud-kitchen-token',
                result.token
              );
              setPassword('');
              setToken(result.token);
            } catch (e) {
              setError(e instanceof Error ? e.message : 'حدث خطأ');
            } finally {
              setLoading(false);
            }
          }}
        >
          <div className="admin-logo">
            <ChefHat size={30} />
          </div>

          <span className="admin-eyebrow">
            ABOUD BROASTER · KITCHEN
          </span>

          <h1>شاشة تشغيل المطبخ</h1>
          <p>سجل الدخول بحساب الموظف المخصص للمطبخ.</p>

          <input
            type="text"
            value={username}
            onChange={e => setUsername(e.target.value)}
            placeholder="اسم المستخدم"
            autoComplete="username"
          />

          <input
            type="password"
            value={password}
            onChange={e => setPassword(e.target.value)}
            placeholder="كلمة المرور"
            autoComplete="current-password"
          />

          <button disabled={loading || !username.trim() || !password}>
            {loading ? 'جارٍ الدخول...' : 'دخول المطبخ'}
          </button>

          {error && <div className="admin-error">{error}</div>}

          <a href="/admin">العودة إلى لوحة الإدارة</a>
        </form>
      </main>
    );
  }

  return (
    <main className="kitchen-modern" dir="rtl">
      <style>{`
        .kitchen-modern {
          min-height: 100vh;
          background: #f4f6fa;
          color: #172033;
          font-family: inherit;
        }

        .km-header {
          background: #151c2e;
          color: white;
          padding: 18px 4%;
          box-shadow: 0 5px 25px rgba(0,0,0,.12);
        }

        .km-header-inner {
          max-width: 1500px;
          margin: auto;
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 20px;
          flex-wrap: wrap;
        }

        .km-brand {
          display: flex;
          align-items: center;
          gap: 13px;
        }

        .km-brand-icon {
          width: 49px;
          height: 49px;
          display: grid;
          place-items: center;
          border-radius: 15px;
          background: #f97316;
          color: white;
        }

        .km-brand small {
          color: #fda46b;
          font-size: 10px;
          font-weight: 800;
          letter-spacing: 2px;
        }

        .km-brand h1 {
          font-size: 21px;
          margin: 4px 0 0;
          font-weight: 800;
        }

        .km-tools {
          display: flex;
          align-items: center;
          flex-wrap: wrap;
          gap: 9px;
        }

        .km-tools button {
          display: flex;
          align-items: center;
          gap: 7px;
          padding: 10px 13px;
          border: 1px solid #3b465c;
          border-radius: 10px;
          background: #252f45;
          color: white;
          cursor: pointer;
          font: inherit;
          font-size: 12px;
          transition: .2s;
        }

        .km-tools button:hover {
          background: #37445d;
        }

        .km-tools button svg {
          width: 16px;
          height: 16px;
        }

        .km-tools .km-sound-on {
          background: #166534;
          border-color: #22c55e;
        }

        .km-live {
          display: flex;
          align-items: center;
          gap: 8px;
          color: #bbf7d0;
          font-size: 12px;
          margin-left: 8px;
        }

        .km-live i {
          width: 8px;
          height: 8px;
          background: #22c55e;
          border-radius: 50%;
          box-shadow: 0 0 0 4px #22c55e25;
        }

        .km-content {
          max-width: 1500px;
          margin: auto;
          padding: 30px 4%;
        }

        .km-welcome {
          display: flex;
          justify-content: space-between;
          align-items: center;
          flex-wrap: wrap;
          gap: 15px;
          margin-bottom: 25px;
        }

        .km-welcome h2 {
          font-size: 25px;
          margin: 0 0 7px;
          font-weight: 850;
        }

        .km-welcome p {
          margin: 0;
          color: #788397;
          font-size: 13px;
        }

        .km-date {
          display: flex;
          align-items: center;
          gap: 8px;
          background: white;
          border: 1px solid #e9edf3;
          padding: 11px 15px;
          border-radius: 12px;
          color: #657187;
          font-size: 12px;
        }

        .km-stats {
          display: grid;
          grid-template-columns: repeat(4, minmax(0,1fr));
          gap: 15px;
          margin-bottom: 30px;
        }

        .km-stat {
          background: white;
          border: 1px solid #e9edf3;
          border-radius: 16px;
          padding: 19px;
          display: flex;
          align-items: center;
          gap: 14px;
          box-shadow: 0 3px 12px rgba(20,35,60,.025);
        }

        .km-stat-icon {
          width: 47px;
          height: 47px;
          min-width: 47px;
          display: grid;
          place-items: center;
          border-radius: 14px;
        }

        .km-stat-icon svg {
          width: 23px;
          height: 23px;
        }

        .km-stat-icon.orange { background: #fff1e7; color: #ea580c; }
        .km-stat-icon.blue { background: #eaf2ff; color: #2563eb; }
        .km-stat-icon.green { background: #e9f9ef; color: #16a34a; }
        .km-stat-icon.dark { background: #edf0f6; color: #475569; }

        .km-stat span {
          display: block;
          color: #8490a2;
          font-size: 12px;
          margin-bottom: 5px;
        }

        .km-stat strong {
          font-size: 27px;
          line-height: 1;
          font-weight: 850;
        }

        .km-board {
          background: white;
          border: 1px solid #e8ecf2;
          border-radius: 18px;
          padding: 23px;
          box-shadow: 0 5px 20px rgba(20,35,60,.035);
        }

        .km-board-head {
          display: flex;
          justify-content: space-between;
          align-items: center;
          flex-wrap: wrap;
          gap: 16px;
          margin-bottom: 22px;
        }

        .km-board-head h2 {
          margin: 0 0 6px;
          font-size: 20px;
          font-weight: 850;
        }

        .km-board-head p {
          color: #8791a1;
          font-size: 12px;
          margin: 0;
        }

        .km-search {
          display: flex;
          align-items: center;
          gap: 9px;
          background: #f7f8fb;
          border: 1px solid #e8ecf2;
          border-radius: 11px;
          padding: 0 13px;
          min-width: 250px;
          max-width: 350px;
          flex: 1;
        }

        .km-search svg {
          color: #98a2b3;
          width: 18px;
          flex-shrink: 0;
        }

        .km-search input {
          width: 100%;
          border: 0;
          outline: 0;
          background: transparent;
          padding: 13px 0;
          font: inherit;
          font-size: 12px;
        }

        .km-filters {
          display: flex;
          gap: 8px;
          flex-wrap: wrap;
          margin-bottom: 23px;
          border-bottom: 1px solid #edf0f4;
          padding-bottom: 17px;
        }

        .km-filter {
          display: flex;
          align-items: center;
          gap: 8px;
          border: 1px solid #e8ecf2;
          border-radius: 10px;
          padding: 10px 14px;
          background: white;
          color: #697589;
          font: inherit;
          font-size: 12px;
          cursor: pointer;
          transition: .2s;
        }

        .km-filter svg {
          width: 16px;
          height: 16px;
        }

        .km-filter b {
          background: #f0f2f6;
          border-radius: 20px;
          padding: 2px 7px;
          font-size: 10px;
        }

        .km-filter.selected {
          background: #172033;
          color: white;
          border-color: #172033;
        }

        .km-filter.selected b {
          background: #ffffff25;
          color: white;
        }

        .km-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(min(100%, 520px), 1fr));
          gap: 20px;
          align-items: stretch;
          width: 100%;
        }

        .km-ticket {
          background: white;
          border: 1px solid #e8ecf2;
          border-radius: 15px;
          overflow: hidden;
          transition: .2s;
          box-shadow: 0 3px 12px rgba(20,35,60,.035);
        }

        .km-ticket:hover {
          transform: translateY(-3px);
          box-shadow: 0 12px 28px rgba(20,35,60,.09);
        }

        .km-ticket.received {
          border-top: 4px solid #f97316;
        }

        .km-ticket.preparing {
          border-top: 4px solid #3b82f6;
        }

        .km-ticket.ready {
          border-top: 4px solid #22a05a;
        }

        .km-ticket-head {
          display: flex;
          justify-content: space-between;
          align-items: center;
          padding: 16px;
          background: #fafbfc;
          border-bottom: 1px solid #edf0f4;
          gap: 8px;
        }

        .km-ticket-number {
          font-size: 19px;
          font-weight: 900;
          display: block;
        }

        .km-ticket-age {
          font-size: 11px;
          color: #8b95a5;
          display: flex;
          align-items: center;
          gap: 5px;
          margin-top: 5px;
        }

        .km-ticket-age svg {
          width: 13px;
          height: 13px;
        }

        .km-status {
          font-size: 10px;
          font-weight: 800;
          padding: 7px 10px;
          border-radius: 20px;
          white-space: nowrap;
        }

        .km-customer {
          padding: 15px 16px;
          display: grid;
          gap: 10px;
          border-bottom: 1px solid #edf0f4;
        }

        .km-customer-name {
          display: flex;
          align-items: center;
          gap: 8px;
          font-size: 14px;
          font-weight: 800;
        }

        .km-customer-name svg {
          color: #f97316;
          width: 17px;
        }

        .km-customer a,
        .km-customer-address {
          display: flex;
          align-items: flex-start;
          gap: 8px;
          color: #68758a;
          text-decoration: none;
          font-size: 11px;
          line-height: 1.7;
          overflow-wrap: anywhere;
        }

        .km-customer a svg,
        .km-customer-address svg {
          width: 14px;
          height: 14px;
          flex-shrink: 0;
          margin-top: 2px;
          color: #98a2b3;
        }

        .km-items {
          padding: 15px 16px;
        }

        .km-items-title {
          display: flex;
          align-items: center;
          gap: 8px;
          font-size: 12px;
          font-weight: 800;
          margin-bottom: 13px;
        }

        .km-items-title svg {
          width: 17px;
          color: #f97316;
        }

        .km-item {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 10px;
          padding: 9px 0;
          border-bottom: 1px dashed #e9edf2;
          font-size: 12px;
        }

        .km-item:last-child {
          border-bottom: 0;
        }

        .km-item b {
          background: #f1f3f7;
          padding: 5px 9px;
          border-radius: 7px;
          white-space: nowrap;
          font-size: 11px;
        }

        .km-notes {
          margin: 0 15px 13px;
          padding: 11px;
          background: #fff8e9;
          border: 1px solid #ffedc3;
          color: #9a6411;
          border-radius: 9px;
          font-size: 11px;
          line-height: 1.8;
        }

        .km-total {
          display: flex;
          justify-content: space-between;
          align-items: center;
          padding: 14px 16px;
          background: #f8f9fb;
          border-top: 1px solid #edf0f4;
        }

        .km-total span {
          color: #788397;
          font-size: 12px;
        }

        .km-total strong {
          font-size: 18px;
          font-weight: 900;
          color: #172033;
        }

        .km-actions {
          padding: 14px 16px 16px;
          display: grid;
          grid-template-columns: 1fr auto;
          gap: 8px;
        }

        .km-primary-action {
          display: flex;
          justify-content: center;
          align-items: center;
          gap: 8px;
          border: 0;
          padding: 13px 10px;
          border-radius: 10px;
          background: #172033;
          color: white;
          font: inherit;
          font-size: 12px;
          font-weight: 800;
          cursor: pointer;
          transition: .2s;
        }

        .km-primary-action:hover {
          background: #f97316;
        }

        .km-primary-action:disabled,
        .km-cancel:disabled {
          opacity: .5;
          cursor: wait;
        }

        .km-primary-action svg {
          width: 17px;
          height: 17px;
        }

        .km-cancel {
          border: 1px solid #fee2e2;
          color: #dc2626;
          background: #fff7f7;
          border-radius: 10px;
          padding: 0 12px;
          font: inherit;
          font-size: 11px;
          cursor: pointer;
        }

        .km-cancel:hover {
          background: #fee2e2;
        }

        .km-empty {
          text-align: center;
          padding: 65px 15px;
          color: #94a0b2;
        }

        .km-empty-icon {
          width: 65px;
          height: 65px;
          margin: 0 auto 17px;
          display: grid;
          place-items: center;
          border-radius: 20px;
          background: #f2f4f8;
          color: #8995a8;
        }

        .km-empty h3 {
          color: #334155;
          font-size: 17px;
          margin: 0 0 8px;
        }

        .km-empty p {
          font-size: 12px;
          margin: 0;
        }

        .km-error {
          padding: 12px 15px;
          background: #fff1f2;
          border: 1px solid #fecdd3;
          color: #be123c;
          border-radius: 10px;
          margin-bottom: 15px;
          font-size: 13px;
        }

        .km-footer {
          text-align: center;
          color: #9aa4b3;
          font-size: 11px;
          padding: 25px 10px;
        }

        @media(max-width:1100px) {
          .km-grid {
            grid-template-columns: repeat(auto-fit, minmax(min(100%, 420px), 1fr));
          }
        }

        @media(max-width:750px) {
          .km-stats { grid-template-columns: repeat(2,minmax(0,1fr)); }
          .km-content { padding: 20px 4%; }
          .km-grid { grid-template-columns: 1fr; }
          .km-board { padding: 15px; }
          .km-welcome h2 { font-size: 20px; }
          .km-tools { width: 100%; }
          .km-live { margin-left: auto; }
          .km-brand h1 { font-size: 17px; }
        }

        @media(max-width:420px) {
          .km-stat { padding: 13px 10px; gap: 9px; }
          .km-stat-icon { width: 39px; height: 39px; min-width: 39px; }
          .km-stat strong { font-size: 22px; }
          .km-stat span { font-size: 10px; }
          .km-tools button { padding: 9px; font-size: 11px; }
          .km-filter { padding: 9px; font-size: 10px; }
          .km-actions { grid-template-columns: 1fr; }
          .km-cancel { padding: 11px; }
        }
      `}</style>

      <header className="km-header">
        <div className="km-header-inner">
          <div className="km-brand">
            <div className="km-brand-icon">
              <ChefHat size={27} />
            </div>
            <div>
              <small>ABOUD BROASTER</small>
              <h1>مركز تشغيل المطبخ</h1>
            </div>
          </div>

          <div className="km-tools">
            <span className="km-live">
              <i /> النظام متصل
            </span>

            <button
              onClick={() => {
                setSound(value => !value);

                if (
                  !sound &&
                  'Notification' in window &&
                  Notification.permission === 'default'
                ) {
                  void Notification.requestPermission();
                }
              }}
              className={sound ? 'km-sound-on' : ''}
            >
              {sound ? <Volume2 /> : <VolumeX />}
              {sound ? 'التنبيه يعمل' : 'تفعيل الصوت'}
            </button>

            <button
              onClick={() => void load()}
              disabled={loading}
            >
              <RefreshCw />
              تحديث
            </button>

            <button
              onClick={async () => {
                try {
                  await fetch('/api/staff/logout', {
                    method: 'POST',
                    headers: {
                      Authorization: `Bearer ${token}`,
                    },
                  });
                } finally {
                  sessionStorage.removeItem('aboud-kitchen-token');
                  setToken('');
                  setOrders([]);
                }
              }}
            >
              <LogOut />
              خروج
            </button>
          </div>
        </div>
      </header>

      <div className="km-content">
        <div className="km-welcome">
          <div>
            <h2>طلبات المطبخ 👨‍🍳</h2>
            <p>
              تابع الطلبات وجهّزها وسلّمها بسهولة من شاشة واحدة.
            </p>
          </div>

          <div className="km-date">
            <CalendarClock size={17} />
            {new Date().toLocaleDateString('ar-YE', {
              weekday: 'long',
              year: 'numeric',
              month: 'long',
              day: 'numeric',
            })}
          </div>
        </div>

        <section className="km-stats">
          <div className="km-stat">
            <div className="km-stat-icon dark">
              <ClipboardList />
            </div>
            <div>
              <span>إجمالي الطلبات النشطة</span>
              <strong>{counts.all}</strong>
            </div>
          </div>

          <div className="km-stat">
            <div className="km-stat-icon orange">
              <BellRing />
            </div>
            <div>
              <span>طلبات جديدة</span>
              <strong>{counts.received}</strong>
            </div>
          </div>

          <div className="km-stat">
            <div className="km-stat-icon blue">
              <CookingPot />
            </div>
            <div>
              <span>قيد التجهيز</span>
              <strong>{counts.preparing}</strong>
            </div>
          </div>

          <div className="km-stat">
            <div className="km-stat-icon green">
              <PackageCheck />
            </div>
            <div>
              <span>جاهزة للتسليم</span>
              <strong>{counts.ready}</strong>
            </div>
          </div>
        </section>

        <section className="km-board">
          <div className="km-board-head">
            <div>
              <h2>لوحة الطلبات</h2>
              <p>
                تحديث تلقائي كل 8 ثوانٍ
                {lastUpdated
                  ? ` · آخر تحديث ${lastUpdated.toLocaleTimeString('ar-YE')}`
                  : ''}
              </p>
            </div>

            <div className="km-search">
              <Search />
              <input
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="ابحث برقم الطلب أو اسم العميل أو الهاتف..."
              />
            </div>
          </div>

          <nav className="km-filters">
            {filters.map(item => {
              const Icon = item.icon;
              const count = counts[item.value as keyof typeof counts];

              return (
                <button
                  key={item.value}
                  className={`km-filter ${filter === item.value ? 'selected' : ''}`}
                  onClick={() => setFilter(item.value)}
                >
                  <Icon />
                  {item.label}
                  <b>{count}</b>
                </button>
              );
            })}
          </nav>

          {error && <div className="km-error">{error}</div>}

          {visible.length === 0 ? (
            <div className="km-empty">
              <div className="km-empty-icon">
                <BellRing size={29} />
              </div>

              <h3>
                {orders.length === 0
                  ? 'المطبخ هادئ حالياً'
                  : 'لا توجد طلبات مطابقة'}
              </h3>

              <p>
                {orders.length === 0
                  ? 'ستظهر الطلبات هنا تلقائياً عند وصولها.'
                  : 'جرّب تغيير البحث أو اختيار قسم آخر.'}
              </p>
            </div>
          ) : (
            <div className="km-grid">
              {visible.map(order => {
                const info = statusInfo[order.status];
                const isUpdating = updating === order.id;

                return (
                  <article
                    className={`km-ticket ${order.status}`}
                    key={order.id}
                  >
                    <div className="km-ticket-head">
                      <div>
                        <span className="km-ticket-number">
                          #{order.orderNumber ?? order.id}
                        </span>

                        <span className="km-ticket-age">
                          <Timer />
                          {orderAge(order.createdAt)}
                        </span>
                      </div>

                      <span
                        className="km-status"
                        style={{
                          color: info.color,
                          background: info.background,
                        }}
                      >
                        {info.label}
                      </span>
                    </div>

                    <div className="km-customer">
                      <div className="km-customer-name">
                        <UserRound />
                        {order.customerName || 'عميل'}
                      </div>

                      {order.customerPhone && (
                        <a href={`tel:${order.customerPhone}`}>
                          <Phone />
                          {order.customerPhone}
                        </a>
                      )}

                      {order.address && (
                        <div className="km-customer-address">
                          <MapPin />
                          {order.address}
                        </div>
                      )}
                    </div>

                    <div className="km-items">
                      <div className="km-items-title">
                        <Utensils />
                        تفاصيل الطلب
                      </div>

                      {(order.items || []).map((item, index) => (
                        <div
                          className="km-item"
                          key={`${item.name}-${index}`}
                        >
                          <span>{item.name}</span>
                          <b>× {item.quantity}</b>
                        </div>
                      ))}
                    </div>

                    {order.notes && (
                      <div className="km-notes">
                        <strong>ملاحظات العميل:</strong>
                        <br />
                        {order.notes}
                      </div>
                    )}

                    <div className="km-total">
                      <span>إجمالي الطلب</span>
                      <strong>{money(order.total)}</strong>
                    </div>

                    <div className="km-actions">
                      {order.status === 'received' && (
                        <button
                          className="km-primary-action"
                          onClick={() =>
                            void updateStatus(order.id, 'preparing')
                          }
                          disabled={isUpdating}
                        >
                          <ChefHat />
                          {isUpdating ? 'جارٍ التحديث...' : 'بدء التجهيز'}
                        </button>
                      )}

                      {order.status === 'preparing' && (
                        <button
                          className="km-primary-action"
                          onClick={() =>
                            void updateStatus(order.id, 'ready')
                          }
                          disabled={isUpdating}
                        >
                          <CheckCircle2 />
                          {isUpdating ? 'جارٍ التحديث...' : 'الطلب جاهز'}
                        </button>
                      )}


                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <footer className="km-footer">
          عبود بروستر · نظام تشغيل المطبخ · حافظ على الشاشة مفتوحة أثناء العمل
        </footer>
      </div>
    </main>
  );
}