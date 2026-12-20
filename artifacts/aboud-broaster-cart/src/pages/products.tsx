
import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  PackagePlus,
  Pencil,
  Trash2,
  ToggleLeft,
  ToggleRight,
  Boxes,
  Search,
  RefreshCw,
  Package,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Image as ImageIcon,
  X,
} from "lucide-react";

type Product = {
  id: number;
  name: string;
  category: string;
  description: string;
  price: number;
  stock: number;
  imageUrl: string;
  active: boolean;
};

type Draft = {
  name: string;
  category: string;
  description: string;
  price: string;
  stock: string;
  imageUrl: string;
  active: boolean;
};

type Filter = "all" | "active" | "inactive" | "out";

const empty: Draft = {
  name: "",
  category: "عام",
  description: "",
  price: "",
  stock: "0",
  imageUrl: "",
  active: true,
};

const money = (n: number) =>
  new Intl.NumberFormat("ar-YE").format(n) + " ر.ي";

export default function ProductsPage() {
  const [key, setKey] = useState(
    () => sessionStorage.getItem("aboud-admin-key") || ""
  );

  const [input, setInput] = useState("");
  const [items, setItems] = useState<Product[]>([]);
  const [draft, setDraft] = useState<Draft>({ ...empty });
  const [editing, setEditing] = useState<number | null>(null);

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");

  const [confirmDelete, setConfirmDelete] = useState<Product | null>(null);

  async function load(secret = key) {
    if (!secret) return;

    setBusy(true);
    setError("");
    setSuccess("");

    try {
      const r = await fetch("/api/admin/products", {
        headers: { "x-admin-key": secret },
      });

      const d = await r.json();

      if (!r.ok) {
        throw new Error(d.error || "تعذر تحميل المنتجات");
      }

      setItems(Array.isArray(d.products) ? d.products : []);
      sessionStorage.setItem("aboud-admin-key", secret);
      setKey(secret);
    } catch (e) {
      setError(e instanceof Error ? e.message : "حدث خطأ أثناء التحميل");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (key) void load(key);
  }, []);

  const stats = useMemo(() => {
    return {
      total: items.length,
      active: items.filter((p) => p.active).length,
      inactive: items.filter((p) => !p.active).length,
      out: items.filter((p) => p.stock <= 0).length,
    };
  }, [items]);

  const filteredItems = useMemo(() => {
    const term = search.trim().toLowerCase();

    return items.filter((p) => {
      const matchesSearch =
        !term ||
        p.name.toLowerCase().includes(term) ||
        p.category.toLowerCase().includes(term) ||
        String(p.id).includes(term);

      const matchesFilter =
        filter === "all"
          ? true
          : filter === "active"
            ? p.active
            : filter === "inactive"
              ? !p.active
              : p.stock <= 0;

      return matchesSearch && matchesFilter;
    });
  }, [items, search, filter]);

  function resetForm() {
    setDraft({ ...empty });
    setEditing(null);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();

    if (!key) {
      setError("سجل الدخول أولاً");
      return;
    }

    const price = Number(draft.price);
    const stock = Number(draft.stock);

    if (!draft.name.trim()) {
      setError("يرجى إدخال اسم المنتج");
      return;
    }

    if (!Number.isFinite(price) || price < 0) {
      setError("السعر غير صحيح");
      return;
    }

    if (!Number.isInteger(stock) || stock < 0) {
      setError("الكمية يجب أن تكون رقماً صحيحاً غير سالب");
      return;
    }

    setBusy(true);
    setError("");
    setSuccess("");

    const body = {
      ...draft,
      name: draft.name.trim(),
      category: draft.category.trim() || "عام",
      description: draft.description.trim(),
      imageUrl: draft.imageUrl.trim(),
      price,
      stock,
    };

    try {
      const r = await fetch(
        editing
          ? `/api/admin/products/${editing}`
          : "/api/admin/products",
        {
          method: editing ? "PATCH" : "POST",
          headers: {
            "content-type": "application/json",
            "x-admin-key": key,
          },
          body: JSON.stringify(body),
        }
      );

      const d = await r.json();

      if (!r.ok) {
        throw new Error(d.error || "تعذر حفظ المنتج");
      }

      resetForm();
      setSuccess(editing ? "تم تحديث المنتج بنجاح" : "تمت إضافة المنتج بنجاح");

      await load(key);
    } catch (e) {
      setError(e instanceof Error ? e.message : "حدث خطأ أثناء الحفظ");
    } finally {
      setBusy(false);
    }
  }

  function edit(p: Product) {
    setEditing(p.id);

    setDraft({
      name: p.name || "",
      category: p.category || "عام",
      description: p.description || "",
      price: String(p.price ?? 0),
      stock: String(p.stock ?? 0),
      imageUrl: p.imageUrl || "",
      active: p.active,
    });

    setError("");
    setSuccess("");

    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function remove() {
    if (!confirmDelete) return;

    setBusy(true);
    setError("");
    setSuccess("");

    try {
      const r = await fetch(
        `/api/admin/products/${confirmDelete.id}`,
        {
          method: "DELETE",
          headers: { "x-admin-key": key },
        }
      );

      const d = await r.json();

      if (!r.ok) {
        throw new Error(d.error || "تعذر حذف المنتج");
      }

      setSuccess("تم حذف المنتج بنجاح");
      setConfirmDelete(null);

      if (editing === confirmDelete.id) {
        resetForm();
      }

      await load(key);
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذر حذف المنتج");
    } finally {
      setBusy(false);
    }
  }

  async function toggle(p: Product) {
    setBusy(true);
    setError("");
    setSuccess("");

    try {
      const r = await fetch(`/api/admin/products/${p.id}`, {
        method: "PATCH",
        headers: {
          "content-type": "application/json",
          "x-admin-key": key,
        },
        body: JSON.stringify({
          ...p,
          active: !p.active,
        }),
      });

      const d = await r.json();

      if (!r.ok) {
        throw new Error(d.error || "تعذر تغيير حالة المنتج");
      }

      setSuccess(
        p.active
          ? "تم إيقاف المنتج"
          : "تم تفعيل المنتج"
      );

      await load(key);
    } catch (e) {
      setError(e instanceof Error ? e.message : "حدث خطأ");
    } finally {
      setBusy(false);
    }
  }

  if (!key) {
    return (
      <main className="admin-login" dir="rtl">
        <form
          className="admin-login-card"
          onSubmit={(e) => {
            e.preventDefault();
            void load(input);
          }}
        >
          <h1>إدارة المنتجات والمخزون</h1>
          <p>أدخل مفتاح الإدارة نفسه المستخدم في لوحة المطعم.</p>

          <input
            type="password"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="مفتاح الإدارة"
            autoComplete="current-password"
          />

          <button disabled={!input.trim() || busy}>
            {busy ? "جارٍ الدخول..." : "دخول"}
          </button>

          {error && <div className="admin-error">{error}</div>}

          <a href="/admin">لوحة الإدارة</a>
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
              <Boxes />
            </div>

            <div>
              <span>ABOUD BROASTER</span>
              <h1>المنتجات والمخزون</h1>
            </div>
          </div>

          <div className="admin-header-actions">
            <a className="admin-icon-button" href="/admin">
              <ArrowRight size={16} />
              لوحة الإدارة
            </a>

            <a className="admin-icon-button" href="/kitchen">
              شاشة المطبخ
            </a>
          </div>
        </div>
      </header>

      <div className="admin-content">
        <div className="admin-welcome">
          <div>
            <span className="admin-eyebrow">PRODUCT MANAGEMENT</span>
            <h2>إدارة قائمة الطعام</h2>
            <p>
              تحكم في المنتجات والأسعار والكميات وتوفر الوجبات.
            </p>
          </div>

          <div className="admin-date">
            {stats.total} منتج مسجل
          </div>
        </div>

        {error && (
          <div className="admin-error admin-inline-error">
            <AlertTriangle size={18} />
            {error}
          </div>
        )}

        {success && (
          <div
            style={{
              padding: "14px 18px",
              borderRadius: 12,
              background: "#eafaf0",
              color: "#16834b",
              marginBottom: 18,
              display: "flex",
              alignItems: "center",
              gap: 10,
              fontWeight: 700,
            }}
          >
            <CheckCircle2 size={19} />
            {success}
          </div>
        )}

        <section
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))",
            gap: 16,
            marginBottom: 24,
          }}
        >
          {[
            {
              title: "إجمالي المنتجات",
              value: stats.total,
              icon: <Boxes />,
              color: "#334155",
            },
            {
              title: "المنتجات المتاحة",
              value: stats.active,
              icon: <CheckCircle2 />,
              color: "#16a34a",
            },
            {
              title: "المنتجات المتوقفة",
              value: stats.inactive,
              icon: <XCircle />,
              color: "#ea580c",
            },
            {
              title: "نفد المخزون",
              value: stats.out,
              icon: <AlertTriangle />,
              color: "#dc2626",
            },
          ].map((item) => (
            <div
              key={item.title}
              style={{
                background: "#fff",
                border: "1px solid #e5e7eb",
                borderRadius: 18,
                padding: 20,
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
                boxShadow: "0 4px 15px rgba(0,0,0,.03)",
              }}
            >
              <div>
                <div style={{ color: "#64748b", fontSize: 14 }}>
                  {item.title}
                </div>
                <strong
                  style={{
                    display: "block",
                    fontSize: 29,
                    marginTop: 5,
                    color: item.color,
                  }}
                >
                  {item.value}
                </strong>
              </div>

              <div style={{ color: item.color }}>
                {item.icon}
              </div>
            </div>
          ))}
        </section>

        <section className="admin-orders" style={{ marginBottom: 22 }}>
          <div className="admin-section-heading">
            <div>
              <span className="admin-eyebrow">
                {editing ? "EDIT PRODUCT" : "NEW PRODUCT"}
              </span>

              <h2>
                {editing ? "تعديل المنتج" : "إضافة منتج جديد"}
              </h2>

              <p>
                أدخل بيانات الوجبة واحفظها في قائمة المنتجات.
              </p>
            </div>
          </div>

          <form onSubmit={save} className="product-form">
            <label>
              اسم الوجبة
              <input
                required
                maxLength={120}
                value={draft.name}
                onChange={(e) =>
                  setDraft({ ...draft, name: e.target.value })
                }
                placeholder="مثال: بروست 4 قطع"
              />
            </label>

            <label>
              التصنيف
              <input
                value={draft.category}
                maxLength={80}
                onChange={(e) =>
                  setDraft({ ...draft, category: e.target.value })
                }
                placeholder="البروست، المشروبات..."
              />
            </label>

            <label>
              السعر (ريال)
              <input
                required
                type="number"
                min="0"
                step="1"
                value={draft.price}
                onChange={(e) =>
                  setDraft({ ...draft, price: e.target.value })
                }
              />
            </label>

            <label>
              الكمية المتوفرة
              <input
                required
                type="number"
                min="0"
                step="1"
                value={draft.stock}
                onChange={(e) =>
                  setDraft({ ...draft, stock: e.target.value })
                }
              />
            </label>

            <label className="product-wide">
              رابط صورة المنتج
              <input
                type="url"
                value={draft.imageUrl}
                onChange={(e) =>
                  setDraft({ ...draft, imageUrl: e.target.value })
                }
                placeholder="https://..."
              />
            </label>

            {draft.imageUrl && (
              <div
                className="product-wide"
                style={{
                  padding: 12,
                  background: "#f8fafc",
                  borderRadius: 12,
                }}
              >
                <div style={{ marginBottom: 8 }}>
                  معاينة الصورة
                </div>

                <img
                  src={draft.imageUrl}
                  alt="معاينة المنتج"
                  style={{
                    width: 150,
                    height: 120,
                    objectFit: "cover",
                    borderRadius: 12,
                  }}
                  onError={(e) => {
                    e.currentTarget.style.display = "none";
                  }}
                />
              </div>
            )}

            <label className="product-wide">
              وصف مختصر
              <textarea
                value={draft.description}
                maxLength={500}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    description: e.target.value,
                  })
                }
                rows={3}
                placeholder="اكتب وصفاً مختصراً للوجبة..."
              />
            </label>

            <label className="product-check">
              <input
                type="checkbox"
                checked={draft.active}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    active: e.target.checked,
                  })
                }
              />
              متاح للطلب
            </label>

            <div className="product-wide product-form-actions">
              <button
                className="admin-primary"
                disabled={busy}
              >
                <PackagePlus size={17} />
                {busy
                  ? "جارٍ الحفظ..."
                  : editing
                    ? "حفظ التعديلات"
                    : "إضافة المنتج"}
              </button>

              {editing && (
                <button
                  type="button"
                  className="admin-refresh"
                  onClick={resetForm}
                  disabled={busy}
                >
                  <X size={16} />
                  إلغاء التعديل
                </button>
              )}
            </div>
          </form>
        </section>

        <section className="admin-orders">
          <div className="admin-section-heading">
            <div>
              <span className="admin-eyebrow">INVENTORY</span>
              <h2>قائمة المنتجات</h2>
              <p>
                ابحث عن المنتجات وتابع حالتها وكمياتها.
              </p>
            </div>

            <button
              className="admin-refresh"
              onClick={() => void load()}
              disabled={busy}
            >
              <RefreshCw size={16} />
              تحديث
            </button>
          </div>

          <div
            style={{
              display: "flex",
              gap: 12,
              flexWrap: "wrap",
              marginBottom: 20,
            }}
          >
            <div
              style={{
                flex: "1 1 250px",
                position: "relative",
              }}
            >
              <Search
                size={19}
                style={{
                  position: "absolute",
                  right: 14,
                  top: 14,
                  color: "#94a3b8",
                }}
              />

              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="ابحث باسم المنتج أو التصنيف أو الرقم..."
                style={{
                  width: "100%",
                  boxSizing: "border-box",
                  padding: "13px 44px 13px 14px",
                  border: "1px solid #e2e8f0",
                  borderRadius: 12,
                  fontSize: 15,
                  background: "#f8fafc",
                }}
              />
            </div>
          </div>

          <div
            style={{
              display: "flex",
              gap: 9,
              flexWrap: "wrap",
              marginBottom: 22,
            }}
          >
            {[
              ["all", "كل المنتجات", stats.total],
              ["active", "المتاحة", stats.active],
              ["inactive", "المتوقفة", stats.inactive],
              ["out", "نفد المخزون", stats.out],
            ].map(([value, label, count]) => (
              <button
                key={value}
                type="button"
                onClick={() => setFilter(value as Filter)}
                style={{
                  border: "1px solid #e2e8f0",
                  borderRadius: 12,
                  padding: "10px 15px",
                  cursor: "pointer",
                  fontWeight: 700,
                  background:
                    filter === value ? "#172033" : "#fff",
                  color: filter === value ? "#fff" : "#64748b",
                }}
              >
                {label} ({count})
              </button>
            ))}
          </div>

          {busy && items.length === 0 ? (
            <div className="admin-empty">
              جارٍ تحميل المنتجات...
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="admin-empty">
              <Package size={36} />

              <h3>
                {items.length === 0
                  ? "لا توجد منتجات مسجلة"
                  : "لا توجد نتائج مطابقة"}
              </h3>

              <p>
                {items.length === 0
                  ? "أضف المنتجات من النموذج أعلاه."
                  : "جرّب تغيير كلمات البحث أو الفلتر."}
              </p>
            </div>
          ) : (
            <div className="product-grid">
              {filteredItems.map((p) => (
                <article className="product-card" key={p.id}>
                  {p.imageUrl ? (
                    <img
                      src={p.imageUrl}
                      alt={p.name}
                      loading="lazy"
                      onError={(e) => {
                        e.currentTarget.style.display = "none";
                      }}
                    />
                  ) : (
                    <div
                      style={{
                        height: 150,
                        display: "grid",
                        placeItems: "center",
                        background: "#f1f5f9",
                        color: "#94a3b8",
                      }}
                    >
                      <ImageIcon size={38} />
                    </div>
                  )}

                  <div className="product-card-body">
                    <div className="product-card-top">
                      <strong>{p.name}</strong>

                      <span
                        className={
                          p.active ? "product-on" : "product-off"
                        }
                      >
                        {p.active ? "متاح" : "متوقف"}
                      </span>
                    </div>

                    <small>
                      {p.category || "عام"} · رقم المنتج: {p.id}
                    </small>

                    <p>{p.description || "لا يوجد وصف"}</p>

                    <b>{money(p.price)}</b>

                    <div
                      style={{
                        marginTop: 10,
                        marginBottom: 12,
                        fontWeight: 700,
                        color:
                          p.stock <= 0
                            ? "#dc2626"
                            : p.stock <= 5
                              ? "#ea580c"
                              : "#16a34a",
                      }}
                    >
                      {p.stock <= 0
                        ? "نفد المخزون"
                        : p.stock <= 5
                          ? `مخزون منخفض: ${p.stock}`
                          : `المخزون: ${p.stock}`}
                    </div>

                    <div className="product-card-actions">
                      <button
                        onClick={() => edit(p)}
                        disabled={busy}
                      >
                        <Pencil size={15} />
                        تعديل
                      </button>

                      <button
                        onClick={() => void toggle(p)}
                        disabled={busy}
                      >
                        {p.active ? (
                          <ToggleRight size={16} />
                        ) : (
                          <ToggleLeft size={16} />
                        )}

                        {p.active ? "إيقاف" : "تفعيل"}
                      </button>

                      <button
                        className="danger"
                        onClick={() => setConfirmDelete(p)}
                        disabled={busy}
                      >
                        <Trash2 size={15} />
                        حذف
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}

          <div
            style={{
              marginTop: 20,
              color: "#64748b",
              fontSize: 13,
              textAlign: "center",
            }}
          >
            عرض {filteredItems.length} من أصل {items.length} منتج
          </div>
        </section>

        <footer className="admin-footer">
          إدارة المنتجات والمخزون · عبود بروستر
        </footer>
      </div>

      {confirmDelete && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15,23,42,.65)",
            display: "grid",
            placeItems: "center",
            zIndex: 9999,
            padding: 20,
          }}
        >
          <div
            style={{
              background: "#fff",
              borderRadius: 18,
              padding: 25,
              width: "100%",
              maxWidth: 400,
              textAlign: "center",
            }}
          >
            <AlertTriangle
              size={42}
              color="#dc2626"
            />

            <h3>تأكيد حذف المنتج</h3>

            <p>
              هل تريد حذف المنتج «{confirmDelete.name}»؟
            </p>

            <div
              style={{
                display: "flex",
                gap: 10,
                marginTop: 20,
              }}
            >
              <button
                className="admin-primary"
                style={{
                  flex: 1,
                  background: "#dc2626",
                }}
                onClick={() => void remove()}
                disabled={busy}
              >
                {busy ? "جارٍ الحذف..." : "نعم، احذف"}
              </button>

              <button
                className="admin-refresh"
                style={{ flex: 1 }}
                onClick={() => setConfirmDelete(null)}
                disabled={busy}
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}