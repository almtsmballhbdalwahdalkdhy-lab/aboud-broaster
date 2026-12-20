import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight, Bell, CheckCircle2, ClipboardList, Clock3, LogOut,
  MapPin, RefreshCw, ShieldCheck, TrendingUp, ChefHat, Truck,
  XCircle, Search, Package, BarChart3, Wallet, Users, UserCog,
  CalendarDays, Filter, Bot, LayoutDashboard
} from 'lucide-react';

type Order = {
  id: number;
  orderNumber: number | null;
  status: string;
  customerName: string;
  customerPhone: string;
  address: string;
  latitude: number;
  longitude: number;
  items: Array<{ name: string; quantity: number; lineTotal: number }>;
  subtotal: number;
  deliveryFee: number;
  total: number;
  createdAt: string;
};

type Summary = {
  totals: {
    orderCount: number;
    revenue: number;
    pendingCount: number;
  };
  recentOrders: Order[];
};

const money = (value: number) =>
  new Intl.NumberFormat('ar-YE').format(value) + ' ر.ي';

const statuses: Record<string, string> = {
  received: 'طلب جديد',
  preparing: 'قيد التجهيز',
  ready: 'جاهز للتسليم',
  delivered: 'تم التسليم',
  cancelled: 'ملغي',
  sent: 'مستلم',
  sending: 'قيد الإرسال',
  unknown: 'بحاجة للتحقق',
  failed: 'فشل الإرسال',
};

const statusFilters = [
  { value: 'all', label: 'كل الطلبات' },
  { value: 'received', label: 'طلبات جديدة' },
  { value: 'preparing', label: 'قيد التجهيز' },
  { value: 'ready', label: 'جاهزة للتسليم' },
  { value: 'delivered', label: 'تم التسليم' },
  { value: 'cancelled', label: 'ملغاة' },
  { value: 'failed', label: 'فشل الإرسال' },
];

const nextActions = [
  { value: 'preparing', label: 'بدء التجهيز', icon: ChefHat },
  { value: 'ready', label: 'جاهز', icon: CheckCircle2 },
  { value: 'delivered', label: 'تم التسليم', icon: Truck },
  { value: 'cancelled', label: 'إلغاء', icon: XCircle },
];

const adminSections = [
  { title: 'التحليلات', description: 'المبيعات وأداء المطعم', href: '/admin/analytics', icon: BarChart3, color: '#2563eb' },
  { title: 'المنتجات', description: 'الأصناف والأسعار', href: '/admin/products', icon: Package, color: '#ea580c' },
  { title: 'المخزون', description: 'المكونات والكميات', href: '/admin/inventory', icon: ClipboardList, color: '#0891b2' },
  { title: 'المالية', description: 'الإيرادات والمصروفات', href: '/admin/finance', icon: Wallet, color: '#16a34a' },
  { title: 'المطبخ', description: 'تجهيز الطلبات', href: '/kitchen', icon: ChefHat, color: '#dc2626' },
  { title: 'الموظفون', description: 'إدارة فريق العمل', href: '/admin/staff', icon: Users, color: '#7c3aed' },
  { title: 'بوابة الموظفين', description: 'خدمات الموظفين', href: '/admin/staff-portal', icon: UserCog, color: '#0d9488' },
  { title: 'الموارد البشرية', description: 'متابعة شؤون الموظفين', href: '/admin/hr-dashboard', icon: CalendarDays, color: '#9333ea' },
  { title: 'الرواتب', description: 'إدارة الرواتب', href: '/admin/payroll', icon: Wallet, color: '#ca8a04' },
  { title: 'المساعد', description: 'المساعد الذكي', href: '/admin/assistant', icon: Bot, color: '#4f46e5' },
];

export default function AdminPage() {
  const [key, setKey] = useState(
    () => sessionStorage.getItem('aboud-admin-key') || ''
  );
  const [input, setInput] = useState('');
  const [data, setData] = useState<Summary | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [updating, setUpdating] = useState<number | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  async function load(secret = key) {
    if (!secret) return;

    setLoading(true);
    setError('');

    try {
      const response = await fetch('/api/admin/summary', {
        headers: { 'x-admin-key': secret },
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || 'تعذر الدخول');
      }

      setData(result);
      sessionStorage.setItem('aboud-admin-key', secret);
      setKey(secret);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'حدث خطأ');
      setData(null);
    } finally {
      setLoading(false);
    }
  }

  async function changeStatus(orderId: number, status: string) {
    setUpdating(orderId);
    setError('');

    try {
      const response = await fetch(
        `/api/admin/orders/${orderId}/status`,
        {
          method: 'PATCH',
          headers: {
            'content-type': 'application/json',
            'x-admin-key': key,
          },
          body: JSON.stringify({ status }),
        }
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || 'تعذر تحديث الطلب');
      }

      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'حدث خطأ');
    } finally {
      setUpdating(null);
    }
  }

  useEffect(() => {
    if (key) void load(key);
  }, []);

  const filteredOrders = useMemo(() => {
    if (!data) return [];

    const query = search.trim().toLowerCase();

    return data.recentOrders.filter(order => {
      const matchesStatus =
        statusFilter === 'all' || order.status === statusFilter;

      const matchesSearch =
        !query ||
        String(order.orderNumber ?? order.id).includes(query) ||
        (order.customerName || '').toLowerCase().includes(query) ||
        (order.customerPhone || '').includes(query);

      return matchesStatus && matchesSearch;
    });
  }, [data, search, statusFilter]);

  if (!data) {
    return (
      <main className="admin-login" dir="rtl">
        <form
          className="admin-login-card"
          onSubmit={e => {
            e.preventDefault();
            void load(input);
          }}
        >
          <div className="admin-logo">
            <ShieldCheck size={30} />
          </div>

          <span className="admin-eyebrow">
            ABOUD BROASTER · MANAGEMENT
          </span>

          <h1>لوحة إدارة المطعم</h1>
          <p>سجّل الدخول لمتابعة الطلبات وإدارة التشغيل.</p>

          <input
            type="password"
            value={input}
            onChange={e => setInput(e.target.value)}
            placeholder="مفتاح دخول الإدارة"
            autoComplete="current-password"
          />

          <button disabled={loading || !input}>
            {loading ? 'جارٍ التحقق...' : 'دخول إلى لوحة التحكم'}
          </button>

          {error && <div className="admin-error">{error}</div>}

          <a href="/">العودة إلى موقع المطعم</a>
        </form>
      </main>
    );
  }

  return (
    <main className="admin-page" dir="rtl">
      <header className="admin-header">
        <div className="admin-header-inner">
          <div className="admin-brand">
            <div className="admin-brand-icon">
              <ChefHat />
            </div>

            <div>
              <span>ABOUD BROASTER</span>
              <h1>مركز إدارة المطعم</h1>
            </div>
          </div>

          <div className="admin-header-actions">
            <span className="admin-live">
              <i /> النظام متصل
            </span>

            <button
              className="admin-icon-button"
              onClick={() => void load()}
              title="تحديث"
              disabled={loading}
            >
              <RefreshCw size={18} />
            </button>

            <button
              className="admin-icon-button"
              onClick={() => {
                sessionStorage.removeItem('aboud-admin-key');
                setData(null);
                setKey('');
              }}
              title="خروج"
            >
              <LogOut size={18} />
            </button>
          </div>
        </div>
      </header>

      <div className="admin-content">
        <div className="admin-welcome">
          <div>
            <span className="admin-eyebrow">نظرة عامة</span>
            <h2>أهلاً بك في إدارة عبود بروستر 👋</h2>
            <p>
              مركز متابعة الطلبات والتشغيل والإدارة من مكان واحد.
            </p>
          </div>

          <div className="admin-date">
            <Clock3 size={16} />
            {new Date().toLocaleDateString('ar-YE', {
              weekday: 'long',
              year: 'numeric',
              month: 'long',
              day: 'numeric',
            })}
          </div>
        </div>

        {error && (
          <div className="admin-error admin-inline-error">
            {error}
          </div>
        )}

        <section className="admin-stats">
          <article className="admin-stat">
            <div className="admin-stat-icon orange">
              <ClipboardList />
            </div>
            <span>كل الطلبات</span>
            <strong>{data.totals.orderCount}</strong>
            <small>منذ تشغيل النظام</small>
          </article>

          <article className="admin-stat">
            <div className="admin-stat-icon green">
              <TrendingUp />
            </div>
            <span>قيمة الطلبات المسجلة</span>
            <strong>{money(data.totals.revenue)}</strong>
            <small>باستثناء الملغي والفاشل</small>
          </article>

          <article className="admin-stat">
            <div className="admin-stat-icon blue">
              <Bell />
            </div>
            <span>طلبات قيد المتابعة</span>
            <strong>{data.totals.pendingCount}</strong>
            <small>تحتاج إجراء من المطعم</small>
          </article>
        </section>

        <section style={{ marginBottom: 30 }}>
          <div className="admin-section-heading">
            <div>
              <span className="admin-eyebrow">MANAGEMENT CENTER</span>
              <h2>
                <LayoutDashboard
                  size={22}
                  style={{ verticalAlign: 'middle', marginLeft: 8 }}
                />
                أقسام الإدارة
              </h2>
              <p>انتقل مباشرة إلى القسم الذي تريد إدارته.</p>
            </div>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(155px, 1fr))',
              gap: 14,
              marginTop: 18,
            }}
          >
            {adminSections.map(section => {
              const Icon = section.icon;

              return (
                <a
                  key={section.href}
                  href={section.href}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    padding: '17px 14px',
                    borderRadius: 14,
                    background: '#fff',
                    border: '1px solid #e9e9e9',
                    textDecoration: 'none',
                    color: '#222',
                    minHeight: 82,
                    transition: 'transform .2s, box-shadow .2s',
                  }}
                  onMouseEnter={e => {
                    e.currentTarget.style.transform = 'translateY(-3px)';
                    e.currentTarget.style.boxShadow =
                      '0 8px 22px rgba(0,0,0,.07)';
                  }}
                  onMouseLeave={e => {
                    e.currentTarget.style.transform = 'translateY(0)';
                    e.currentTarget.style.boxShadow = 'none';
                  }}
                >
                  <span
                    style={{
                      width: 43,
                      height: 43,
                      minWidth: 43,
                      borderRadius: 12,
                      display: 'grid',
                      placeItems: 'center',
                      background: `${section.color}15`,
                      color: section.color,
                    }}
                  >
                    <Icon size={22} />
                  </span>

                  <span>
                    <strong
                      style={{
                        display: 'block',
                        fontSize: 14,
                        marginBottom: 5,
                      }}
                    >
                      {section.title}
                    </strong>
                    <small style={{ color: '#777', fontSize: 11 }}>
                      {section.description}
                    </small>
                  </span>
                </a>
              );
            })}
          </div>
        </section>

        <section className="admin-orders">
          <div className="admin-section-heading">
            <div>
              <span className="admin-eyebrow">ORDER MANAGEMENT</span>
              <h2>طلبات الزبائن</h2>
              <p>
                ابحث عن الطلبات وتابع حالتها وحدّثها من هنا.
              </p>
            </div>

            <button
              className="admin-refresh"
              onClick={() => void load()}
              disabled={loading}
            >
              <RefreshCw size={16} />
              {loading ? 'جارٍ التحديث...' : 'تحديث القائمة'}
            </button>
          </div>

          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 12,
              margin: '20px 0',
            }}
          >
            <div
              style={{
                flex: '1 1 230px',
                display: 'flex',
                alignItems: 'center',
                gap: 9,
                padding: '0 13px',
                border: '1px solid #ddd',
                borderRadius: 10,
                background: '#fff',
              }}
            >
              <Search size={18} color="#888" />
              <input
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="ابحث برقم الطلب أو الاسم أو الهاتف..."
                style={{
                  width: '100%',
                  minWidth: 0,
                  border: 0,
                  outline: 0,
                  padding: '13px 0',
                  background: 'transparent',
                  font: 'inherit',
                }}
              />
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '0 12px',
                border: '1px solid #ddd',
                borderRadius: 10,
                background: '#fff',
              }}
            >
              <Filter size={17} color="#888" />
              <select
                value={statusFilter}
                onChange={e => setStatusFilter(e.target.value)}
                style={{
                  border: 0,
                  outline: 0,
                  padding: '12px 0',
                  background: 'transparent',
                  font: 'inherit',
                  cursor: 'pointer',
                }}
              >
                {statusFilters.map(status => (
                  <option key={status.value} value={status.value}>
                    {status.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div
            style={{
              marginBottom: 15,
              color: '#777',
              fontSize: 13,
            }}
          >
            <ClipboardList
              size={15}
              style={{ verticalAlign: 'middle', marginLeft: 5 }}
            />
            عدد الطلبات المعروضة: <strong>{filteredOrders.length}</strong>
            {' '}من أصل {data.recentOrders.length} طلب محمّل
          </div>

          {filteredOrders.length === 0 ? (
            <div className="admin-empty">
              <ClipboardList size={38} />
              <h3>
                {data.recentOrders.length === 0
                  ? 'لا توجد طلبات حتى الآن'
                  : 'لا توجد نتائج مطابقة'}
              </h3>
              <p>
                {data.recentOrders.length === 0
                  ? 'عندما يرسل أحد الزبائن طلباً سيظهر هنا.'
                  : 'جرّب تغيير كلمة البحث أو حالة الطلب.'}
              </p>
            </div>
          ) : (
            <div className="admin-order-list">
              {filteredOrders.map(o => (
                <article className="admin-order-card" key={o.id}>
                  <div className="admin-order-top">
                    <div>
                      <span className="admin-order-number">
                        طلب #{o.orderNumber ?? o.id}
                      </span>

                      <span className={`admin-status status-${o.status}`}>
                        {statuses[o.status] || o.status}
                      </span>
                    </div>

                    <time>
                      {new Date(o.createdAt).toLocaleString('ar-YE')}
                    </time>
                  </div>

                  <div className="admin-customer">
                    <strong>{o.customerName}</strong>

                    <a href={`tel:${o.customerPhone}`}>
                      {o.customerPhone}
                    </a>

                    {o.address && (
                      <span>
                        <MapPin size={14} />
                        {o.address}
                      </span>
                    )}
                  </div>

                  <div className="admin-order-items">
                    {Array.isArray(o.items)
                      ? o.items.map((item, index) => (
                          <span key={`${item.name}-${index}`}>
                            {item.name} <b>× {item.quantity}</b>
                          </span>
                        ))
                      : null}
                  </div>

                  <div className="admin-order-bottom">
                    <strong>{money(o.total)}</strong>

                    <div className="admin-order-actions">
                      {o.status !== 'delivered' &&
                        o.status !== 'cancelled' &&
                        nextActions
                          .filter(
                            action =>
                              !(
                                o.status === 'ready' &&
                                action.value === 'preparing'
                              ) &&
                              !(
                                o.status === 'preparing' &&
                                action.value === 'preparing'
                              )
                          )
                          .map(action => {
                            const Icon = action.icon;

                            return (
                              <button
                                key={action.value}
                                disabled={updating === o.id}
                                className={`admin-action action-${action.value}`}
                                onClick={() =>
                                  void changeStatus(o.id, action.value)
                                }
                              >
                                <Icon size={14} />
                                {action.label}
                              </button>
                            );
                          })}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        <footer className="admin-footer">
          عبود بروستر · لوحة الإدارة الداخلية · حافظ على سرية مفتاح الدخول
        </footer>
      </div>
    </main>
  );
}