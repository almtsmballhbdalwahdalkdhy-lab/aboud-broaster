import { useCallback, useEffect, useState } from "react";
import {
  Bike,
  LogOut,
  MapPin,
  Phone,
  RefreshCw,
  CheckCircle2,
  Package,
  Clock,
  Truck,
} from "lucide-react";

type DeliveryOrder = {
  id: number;
  orderNumber: number;
  status: string;
  customerName: string;
  customerPhone: string;
  address: string;
  notes?: string | null;
  items: unknown;
  total: number;
  createdAt: string;
};

type Employee = {
  id: number;
  name: string;
  username: string;
  role: string;
};

export default function DeliveryPage() {
  const [token, setToken] = useState(
    () => localStorage.getItem("aboud-staff-token") || "",
  );

  const [employee, setEmployee] = useState<Employee | null>(null);
  const [orders, setOrders] = useState<DeliveryOrder[]>([]);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);

  const request = useCallback(
    async (path: string, method = "GET", body?: unknown) => {
      const response = await fetch(`/api${path}`, {
        method,
        headers: {
          "content-type": "application/json",
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "تعذر تنفيذ الطلب");
      }

      return data;
    },
    [token],
  );

  const loadOrders = useCallback(async () => {
    if (!token) return;

    setLoading(true);

    try {
      const data = await request("/delivery/orders");
      setOrders(data.recentOrders || []);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذر تحميل الطلبات");
    } finally {
      setLoading(false);
    }
  }, [token, request]);

  useEffect(() => {
    if (token) {
      void loadOrders();
    }
  }, [token, loadOrders]);
  useEffect(() => {
    if (!token || employee) return;

    let active = true;

    request("/staff/me")
      .then((data) => {
        if (!active) return;
        if (data.employee?.role !== "delivery") {
          throw new Error("��� ������ ��� ���� ���� �����");
        }
        setEmployee(data.employee);
        setError("");
      })
      .catch((e) => {
        if (!active) return;
        localStorage.removeItem("aboud-staff-token");
        setToken("");
        setEmployee(null);
        setError(e instanceof Error ? e.message : "����� �����ɡ ��� ������ ������");
      });

    return () => {
      active = false;
    };
  }, [token, employee, request]);

  useEffect(() => {
    if (!token || !employee) return;

    const timer = window.setInterval(() => {
      void loadOrders();
    }, 15000);

    return () => window.clearInterval(timer);
  }, [token, employee, loadOrders]);

  async function login(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");

    try {
      const response = await fetch("/api/staff/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username, password }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "بيانات الدخول غير صحيحة");
      }

      if (data.employee?.role !== "delivery") {
        throw new Error("هذا الحساب ليس حساب موظف توصيل");
      }

      localStorage.setItem("aboud-staff-token", data.token);
      setEmployee(data.employee);
      setToken(data.token);
      setPassword("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذر تسجيل الدخول");
    } finally {
      setBusy(false);
    }
  }

  async function updateStatus(order: DeliveryOrder, status: string) {
    setBusy(true);
    setError("");

    try {
      await request(`/admin/orders/${order.id}/status`, "PATCH", {
        status,
      });

      await loadOrders();
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذر تحديث الطلب");
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    try {
      await request("/staff/logout", "POST", {});
    } catch {
      // Continue logging out locally.
    }

    localStorage.removeItem("aboud-staff-token");
    setToken("");
    setEmployee(null);
    setOrders([]);
  }

  function formatItems(items: unknown) {
    if (!Array.isArray(items)) return "تفاصيل الطلب";

    return items
      .map((item: any) => {
        const name = item.name || item.productName || "منتج";
        const quantity = item.quantity || 1;
        return `${name} × ${quantity}`;
      })
      .join("، ");
  }

  function formatTime(value: string) {
    return new Intl.DateTimeFormat("ar-YE", {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(value));
  }

  if (!employee) {
    return (
      <main className="admin-login" dir="rtl">
        <form className="admin-login-card" onSubmit={login}>
          <div className="admin-brand-icon">
            <Bike />
          </div>

          <h1>بوابة موظف التوصيل</h1>
          <p>سجل الدخول بحسابك الوظيفي للبدء باستلام الطلبات.</p>

          <label>
            اسم المستخدم
            <input
              required
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              dir="ltr"
            />
          </label>

          <label>
            كلمة المرور
            <input
              required
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>

          <button disabled={busy}>
            {busy ? "جارٍ تسجيل الدخول..." : "دخول موظف التوصيل"}
          </button>

          {error && <p className="admin-error">{error}</p>}
        </form>
      </main>
    );
  }

  const readyCount = orders.filter((o) => o.status === "ready").length;
  const sendingCount = orders.filter((o) => o.status === "sending").length;

  return (
    <main className="admin-page" dir="rtl">
      <header className="admin-header">
        <div className="admin-header-inner">
          <div className="admin-brand">
            <div className="admin-brand-icon">
              <Bike />
            </div>

            <div>
              <span>ABOUD BROASTER</span>
              <h1>إدارة التوصيل</h1>
            </div>
          </div>

          <button className="admin-icon-button" onClick={logout}>
            <LogOut size={17} />
            تسجيل الخروج
          </button>
        </div>
      </header>

      <div className="admin-content">
        <section className="admin-orders">
          <div className="admin-welcome">
            <div>
              <span className="admin-eyebrow">DELIVERY DASHBOARD</span>
              <h2>مرحباً، {employee.name}</h2>
              <p>تابع الطلبات الجاهزة وقم بتوصيلها للعملاء.</p>
            </div>

            <button
              className="admin-icon-button"
              disabled={loading}
              onClick={() => void loadOrders()}
            >
              <RefreshCw size={17} />
              تحديث
            </button>
          </div>

          <div className="admin-stats">
            <div className="admin-stat-card">
              <Package />
              <span>طلبات جاهزة</span>
              <strong>{readyCount}</strong>
            </div>

            <div className="admin-stat-card">
              <Truck />
              <span>قيد التوصيل</span>
              <strong>{sendingCount}</strong>
            </div>
          </div>

          {error && <p className="admin-error">{error}</p>}

          <div className="admin-section-heading">
            <h2>طلبات التوصيل</h2>
            <span>{orders.length} طلب</span>
          </div>

          {loading && orders.length === 0 && (
            <p>جارٍ تحميل الطلبات...</p>
          )}

          {!loading && orders.length === 0 && (
            <div className="product-card">
              <div className="product-card-body">
                <Package size={36} />
                <h3>لا توجد طلبات حالياً</h3>
                <p>ستظهر هنا الطلبات بمجرد تجهيزها من المطبخ.</p>
              </div>
            </div>
          )}

          <div className="admin-orders-grid">
            {orders.map((order) => (
              <article className="product-card" key={order.id}>
                <div className="product-card-body">
                  <div className="admin-welcome">
                    <div>
                      <span className="admin-eyebrow">
                        ORDER #{order.orderNumber}
                      </span>

                      <h3>{order.customerName || "عميل"}</h3>
                    </div>

                    <span className="product-on">
                      {order.status === "ready"
                        ? "جاهز للاستلام"
                        : "قيد التوصيل"}
                    </span>
                  </div>

                  <p>
                    <Phone size={16} /> {order.customerPhone}
                  </p>

                  <p>
                    <MapPin size={16} /> {order.address || "لا يوجد عنوان"}
                  </p>

                  <p>
                    <Clock size={16} /> {formatTime(order.createdAt)}
                  </p>

                  <div className="product-description">
                    <strong>تفاصيل الطلب:</strong>
                    <p>{formatItems(order.items)}</p>
                  </div>

                  {order.notes && (
                    <p>
                      <strong>ملاحظات:</strong> {order.notes}
                    </p>
                  )}

                  <h3>
                    الإجمالي:{" "}
                    {Number(order.total).toLocaleString("ar-YE")} ريال
                  </h3>

                  <div className="product-card-actions">
                    {order.status === "ready" && (
                      <button
                        className="admin-primary"
                        disabled={busy}
                        onClick={() =>
                          void updateStatus(order, "sending")
                        }
                      >
                        <Truck size={17} />
                        استلام للتوصيل
                      </button>
                    )}

                    {order.status === "sending" && (
                      <button
                        className="admin-primary"
                        disabled={busy}
                        onClick={() =>
                          void updateStatus(order, "delivered")
                        }
                      >
                        <CheckCircle2 size={17} />
                        تم التسليم
                      </button>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>

          <p className="admin-footer">
            يتم تحديث الطلبات تلقائياً كل 15 ثانية.
          </p>
        </section>
      </div>
    </main>
  );
}

