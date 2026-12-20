import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createOrder } from '@workspace/api-client-react';
import {
  ArrowLeft,
  Check,
  ClipboardCheck,
  CookingPot,
  Bike,
  House,
  ChevronLeft,
  CreditCard,
  Flame,
  GlassWater,
  MapPin,
  Minus,
  Pizza,
  Plus,
  Salad,
  Search,
  Send,
  Sandwich,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Soup,
  Trash2,
  Utensils,
  X,
  type LucideIcon,
} from 'lucide-react';
import { geoJSON } from 'leaflet';
import type { Feature, FeatureCollection, GeoJsonObject, MultiPolygon, Point, Polygon } from 'geojson';
import booleanPointInPolygon from '@turf/boolean-point-in-polygon';
import { CircleMarker, GeoJSON as LeafletGeoJSON, MapContainer, TileLayer, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import sanaaBoundary from './data/sanaa-boundary.geojson';
import { ErrorBoundary } from '@/components/error-boundary';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import NotFound from '@/pages/not-found';
import AdminPage from '@/pages/admin';
import KitchenPage from '@/pages/kitchen';
import DeliveryPage from '@/pages/delivery';
import ProductsPage from '@/pages/products';
import FinancePage from '@/pages/finance';
import InventoryPage from '@/pages/inventory';
import StaffPage from '@/pages/staff';
import StaffPortal from '@/pages/staff-portal';
import PayrollPage from '@/pages/payroll';
import HRDashboard from '@/pages/hr-dashboard';
import AnalyticsPage from '@/pages/analytics';
import AssistantPage from '@/pages/assistant';
import { Route, Switch, useLocation, Router as WouterRouter } from 'wouter';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

type MenuCategory =
  | 'broast'
  | 'grill'
  | 'shawarma'
  | 'falafel'
  | 'snacks'
  | 'pizza'
  | 'juice'
  | 'burger';

type ProductKind =
  | MenuCategory
  | 'crispy'
  | 'meal'
  | 'sauce';

interface MenuProduct {
  id: string;
  name: string;
  price: number;
  category: MenuCategory;
  kind: ProductKind;
  description: string;
  imageUrl?: string;
}

interface CartItem {
  id: string;
  name: string;
  description: string;
  price: number;
  category: MenuCategory;
  quantity: number;
  kind: ProductKind;
  imageUrl?: string;
}

interface Category {
  id: MenuCategory;
  name: string;
  description: string;
  icon: LucideIcon;
  image: string;
}

type CheckoutStep = 'cart' | 'location' | 'summary';
type LocationStatus = 'idle' | 'loading' | 'inside' | 'outside' | 'error' | 'boundary-error';

interface DeliveryLocation {
  latitude: number;
  longitude: number;
  inside: boolean;
}

interface CustomerDetails {
  name: string;
  phone: string;
  address: string;
  notes: string;
}

interface TrackedOrder {
  orderNumber: number;
  customer: CustomerDetails;
  items: CartItem[];
  location: DeliveryLocation;
  subtotal: number;
  delivery: number;
  total: number;
  createdAt: string;
  status: 'received' | 'preparing' | 'ready' | 'sending' | 'delivered' | 'cancelled';
}

const categories: Category[] = [
  { id: 'broast', name: 'البروست', description: 'قرمشة عبود الأصلية', icon: Flame, image: 'images/broast.jpg' },
  { id: 'grill', name: 'الشواية', description: 'على الفحم وبالطعم البيتي', icon: Utensils, image: 'images/grill.jpg' },
  { id: 'shawarma', name: 'الشاورما والفاهيتا', description: 'لفائف وصحون تشبع', icon: Sandwich, image: 'images/shawarma.jpg' },
  { id: 'falafel', name: 'الفلافل', description: 'طعمية طازجة كل يوم', icon: Salad, image: 'images/falafel.jpg' },
  { id: 'snacks', name: 'شكن فرايز والشيبس', description: 'لقيمات مقرمشة للمشاركة', icon: Soup, image: 'images/chicken-fries.jpg' },
  { id: 'pizza', name: 'البيتزا والفطائر', description: 'تطلع ساخنة من الفرن', icon: Pizza, image: 'images/pizza.jpg' },
  { id: 'juice', name: 'العصائر', description: 'باردة ومنعشة', icon: GlassWater, image: 'images/drinks.jpg' },
  { id: 'burger', name: 'البرجر والزنجر', description: 'سندوتشات على مزاجك', icon: Sandwich, image: 'images/burger-zinger.jpg' },
];

const menuProducts: MenuProduct[] = [
  {
    id: 'broast-two-with-sides',
    name: 'نفر بروست 2 قطع مع الإضافات',
    price: 900,
    category: 'broast',
    kind: 'broast',
    description: 'قطعتان بروست مع البطاطا والخبز والصوص',
  },
  {
    id: 'broast-two-rice',
    name: 'نفر بروست 2 قطع + نفر رز',
    price: 1200,
    category: 'broast',
    kind: 'broast',
    description: 'قطعتان بروست مع نفر رز وإضافات عبود',
  },
  {
    id: 'whole-broast',
    name: 'حبة بروست كامل مع التوابع',
    price: 3500,
    category: 'broast',
    kind: 'broast',
    description: 'دجاج بروست كامل مع البطاطا والخبز والصوص',
  },
  {
    id: 'family-broast',
    name: 'وجبة عائلي بروست 12 قطعة',
    price: 3500,
    category: 'broast',
    kind: 'broast',
    description: 'اثنا عشر قطعة بروست للمّة العائلية',
  },
  {
    id: 'family-broast-with-drinks',
    name: 'وجبة عائلي بروست 12 قطعة + 5 خبز + 5 مشروب',
    price: 5600,
    category: 'broast',
    kind: 'broast',
    description: 'وجبة عائلية كاملة مع الخبز والمشروبات الغازية',
  },
  {
    id: 'chicken-fingers',
    name: 'وجبة أصابع دجاج 5 قطع مع التوابع',
    price: 1200,
    category: 'broast',
    kind: 'crispy',
    description: 'خمس أصابع دجاج مقرمشة مع البطاطا والصوص',
  },
  {
    id: 'whole-grilled-chicken',
    name: 'حبة شواية',
    price: 1800,
    category: 'grill',
    kind: 'grill',
    description: 'دجاجة مشوية بتتبيلة عبود الخاصة',
  },
  {
    id: 'half-grilled-chicken',
    name: 'نصف شواية',
    price: 900,
    category: 'grill',
    kind: 'grill',
    description: 'نصف دجاجة مشوية مع التوابع',
  },
  {
    id: 'quarter-grilled-chicken',
    name: 'ربع شواية',
    price: 500,
    category: 'grill',
    kind: 'grill',
    description: 'ربع دجاجة مشوية مع الإضافات',
  },
  {
    id: 'half-grilled-rice',
    name: 'نصف شواية مع نفر رز',
    price: 1200,
    category: 'grill',
    kind: 'grill',
    description: 'نصف شواية مع نفر رز أبيض',
  },
  {
    id: 'rice-plate',
    name: 'نفر رز',
    price: 300,
    category: 'grill',
    kind: 'grill',
    description: 'رز عبود المتبّل الطازج',
  },
  {
    id: 'shawarma-large-platter',
    name: 'صحن شاورما كبير 12 قطعة + حمص + 3 مشروب',
    price: 2200,
    category: 'shawarma',
    kind: 'shawarma',
    description: 'اثنتا عشرة قطعة شاورما مع حمص وثلاثة مشروبات',
  },
  {
    id: 'shawarma-medium-platter',
    name: 'صحن شاورما وسط 9 قطع + حمص + 3 مشروب',
    price: 1600,
    category: 'shawarma',
    kind: 'shawarma',
    description: 'تسع قطع شاورما مع حمص وثلاثة مشروبات',
  },
  {
    id: 'arabic-shawarma',
    name: 'سندوتش شاورما عربي',
    price: 400,
    category: 'shawarma',
    kind: 'shawarma',
    description: 'شاورما دجاج بخلطة عبود داخل خبز عربي',
  },
  {
    id: 'large-saj-shawarma',
    name: 'سندوتش شاورما صاج كبير',
    price: 700,
    category: 'shawarma',
    kind: 'shawarma',
    description: 'شاورما كبيرة على الصاج مع الخضار والصوص',
  },
  {
    id: 'moka-rocket',
    name: 'صاروخ موكا',
    price: 500,
    category: 'shawarma',
    kind: 'shawarma',
    description: 'سندوتش موكا طويل ومليان بالنكهة',
  },
  {
    id: 'moka-fajita',
    name: 'فاهيتا موكا مع جبن موزريلا',
    price: 750,
    category: 'shawarma',
    kind: 'shawarma',
    description: 'فاهيتا دجاج مع جبنة موزريلا وصوص خاص',
  },
  {
    id: 'arabic-fajita',
    name: 'فاهيتا خبز عربي مع الجبن',
    price: 700,
    category: 'shawarma',
    kind: 'shawarma',
    description: 'فاهيتا دجاج بخبز عربي وجبن ذائب',
  },
  {
    id: 'falafel-platter',
    name: 'صحن فلافل 8 قطع + حمص + 3 مشروب',
    price: 1250,
    category: 'falafel',
    kind: 'falafel',
    description: 'ثماني سندوتشات فلافل مع حمص وثلاثة مشروبات',
  },
  {
    id: 'large-moka-falafel',
    name: 'فلافل موكا كبير',
    price: 300,
    category: 'falafel',
    kind: 'falafel',
    description: 'فلافل موكا كبيرة مع السلطة والصوص',
  },
  {
    id: 'arabic-falafel',
    name: 'فلافل خبز عربي',
    price: 200,
    category: 'falafel',
    kind: 'falafel',
    description: 'سندوتش فلافل في خبز عربي طازج',
  },
  {
    id: 'shami-falafel',
    name: 'فلافل خبز شامي',
    price: 150,
    category: 'falafel',
    kind: 'falafel',
    description: 'فلافل مقرمشة في خبز شامي',
  },
  {
    id: 'regular-falafel',
    name: 'فلافل خبز عادي',
    price: 100,
    category: 'falafel',
    kind: 'falafel',
    description: 'سندوتش فلافل خفيف وسريع',
  },
  {
    id: 'taameya-five',
    name: 'خمس حبات طعمية مع الصوص',
    price: 100,
    category: 'falafel',
    kind: 'falafel',
    description: 'خمس حبات طعمية ساخنة مع صوص عبود',
  },
  {
    id: 'large-chicken-fries',
    name: 'صحن شكن فرايز كبير',
    price: 1200,
    category: 'snacks',
    kind: 'snacks',
    description: 'بطاطا مع قطع الدجاج المقرمشة والصوص',
  },
  {
    id: 'medium-chicken-fries',
    name: 'صحن شكن فرايز وسط',
    price: 1000,
    category: 'snacks',
    kind: 'snacks',
    description: 'حجم وسط من الشكن فرايز الشهير',
  },
  {
    id: 'chicken-crispy-roll',
    name: 'كريسي رول دجاج',
    price: 1000,
    category: 'snacks',
    kind: 'crispy',
    description: 'رول مقرمش محشو بالدجاج والصوص',
  },
  {
    id: 'shawarma-crispy-roll',
    name: 'كريسي رول شاورما',
    price: 800,
    category: 'snacks',
    kind: 'crispy',
    description: 'رول مقرمش بحشوة الشاورما المتبلة',
  },
  {
    id: 'large-chips',
    name: 'صحن شيبس كبير مع الصوص',
    price: 700,
    category: 'snacks',
    kind: 'snacks',
    description: 'شيبس مقرمش مع صوص من اختيارك',
  },
  {
    id: 'medium-chips',
    name: 'صحن شيبس وسط مع الصوص',
    price: 500,
    category: 'snacks',
    kind: 'snacks',
    description: 'شيبس وسط مع صوص عبود',
  },
  {
    id: 'small-chips',
    name: 'صحن شيبس صغير',
    price: 200,
    category: 'snacks',
    kind: 'snacks',
    description: 'حجم صغير مناسب للقرمشة',
  },
  {
    id: 'vegetable-pizza-large',
    name: 'بيتزا خضار — كبير',
    price: 1800,
    category: 'pizza',
    kind: 'pizza',
    description: 'بيتزا خضار كبيرة بجبن ذائب',
  },
  {
    id: 'vegetable-pizza-medium',
    name: 'بيتزا خضار — وسط',
    price: 1200,
    category: 'pizza',
    kind: 'pizza',
    description: 'بيتزا خضار وسط بجبن ذائب',
  },
  {
    id: 'chicken-pizza-large',
    name: 'بيتزا دجاج رجالي — كبير',
    price: 2000,
    category: 'pizza',
    kind: 'pizza',
    description: 'بيتزا دجاج رجالي كبيرة وغنية بالحشوة',
  },
  {
    id: 'chicken-pizza-medium',
    name: 'بيتزا دجاج رجالي — وسط',
    price: 1500,
    category: 'pizza',
    kind: 'pizza',
    description: 'بيتزا دجاج رجالي وسط',
  },
  {
    id: 'mix-pizza-large',
    name: 'بيتزا مكس — كبير',
    price: 2000,
    category: 'pizza',
    kind: 'pizza',
    description: 'مكس من ألذ الإضافات في حجم كبير',
  },
  {
    id: 'mix-pizza-medium',
    name: 'بيتزا مكس — وسط',
    price: 1500,
    category: 'pizza',
    kind: 'pizza',
    description: 'مكس من ألذ الإضافات في حجم وسط',
  },
  {
    id: 'chicken-pie',
    name: 'فطيرة دجاج',
    price: 600,
    category: 'pizza',
    kind: 'pizza',
    description: 'فطيرة دجاج مخبوزة حتى الاحمرار',
  },
  {
    id: 'vegetable-pie',
    name: 'فطيرة خضار',
    price: 500,
    category: 'pizza',
    kind: 'pizza',
    description: 'فطيرة خضار خفيفة ولذيذة',
  },
  {
    id: 'cheese-pie',
    name: 'فطيرة أجبان',
    price: 500,
    category: 'pizza',
    kind: 'pizza',
    description: 'فطيرة أجبان ذائبة من الفرن',
  },
  {
    id: 'max-pie',
    name: 'فطيرة ماكس',
    price: 800,
    category: 'pizza',
    kind: 'pizza',
    description: 'فطيرة ماكس بحشوة عبود الغنية',
  },
  {
    id: 'mango-large',
    name: 'منجا مركز — كبير',
    price: 500,
    category: 'juice',
    kind: 'juice',
    description: 'منجا مركز بارد ومنعش',
  },
  {
    id: 'mango-medium',
    name: 'منجا مركز — وسط',
    price: 300,
    category: 'juice',
    kind: 'juice',
    description: 'منجا مركز بارد بحجم وسط',
  },
  {
    id: 'strawberry-large',
    name: 'فراولة — كبير',
    price: 600,
    category: 'juice',
    kind: 'juice',
    description: 'عصير فراولة طازج بارد',
  },
  {
    id: 'strawberry-medium',
    name: 'فراولة — وسط',
    price: 400,
    category: 'juice',
    kind: 'juice',
    description: 'عصير فراولة طازج بحجم وسط',
  },
  {
    id: 'lemon-ice',
    name: 'ليم مركز مع الثلج',
    price: 150,
    category: 'juice',
    kind: 'juice',
    description: 'ليم منعش ومركز مع الثلج',
  },
  {
    id: 'mixed-juice-large',
    name: 'مجموع — كبير',
    price: 600,
    category: 'juice',
    kind: 'juice',
    description: 'خلطة عصائر عبود المنعشة',
  },
  {
    id: 'mixed-juice-medium',
    name: 'مجموع — وسط',
    price: 400,
    category: 'juice',
    kind: 'juice',
    description: 'خلطة عصائر عبود بحجم وسط',
  },
  {
    id: 'soft-drink',
    name: 'مشروب غازي',
    price: 100,
    category: 'juice',
    kind: 'juice',
    description: 'مشروب غازي بارد',
  },
  {
    id: 'chicken-cheese-burger',
    name: 'برجر دجاج مع الجبن',
    price: 500,
    category: 'burger',
    kind: 'burger',
    description: 'برجر دجاج طري مع الجبن والخضار',
  },
  {
    id: 'zinger-cheese-burger',
    name: 'زنجر برجر مع الجبن',
    price: 700,
    category: 'burger',
    kind: 'burger',
    description: 'زنجر مقرمش مع الجبن والصوص',
  },
  {
    id: 'large-moka-zinger',
    name: 'زنجر كبير موكا مع الجبن',
    price: 800,
    category: 'burger',
    kind: 'burger',
    description: 'زنجر موكا كبير مع جبن ذائب',
  },
  {
    id: 'tortilla-zinger',
    name: 'زنجر تورتيلا مع الجبن',
    price: 600,
    category: 'burger',
    kind: 'burger',
    description: 'زنجر تورتيلا مع الجبن والخضار',
  },
];

const categoryIconClasses: Record<MenuCategory, string> = {
  broast: 'menu-art--broast',
  grill: 'menu-art--grill',
  shawarma: 'menu-art--shawarma',
  falafel: 'menu-art--falafel',
  snacks: 'menu-art--snacks',
  pizza: 'menu-art--pizza',
  juice: 'menu-art--juice',
  burger: 'menu-art--burger',
};

const SUPPORT_PHONE = '772884936';
const formatPrice = (price: number) => new Intl.NumberFormat('en-US').format(price);
const CART_STORAGE_KEY = 'aboud-broaster-cart-items';
const getCategoryImageUrl = (category: MenuCategory) => {
  const categoryData = categories.find((item) => item.id === category);
  return categoryData ? `${import.meta.env.BASE_URL}${categoryData.image}` : '';
};
const restoreCart = (): CartItem[] => {
  if (typeof window === 'undefined') return [];
  try {
    const stored = JSON.parse(window.localStorage.getItem(CART_STORAGE_KEY) ?? 'null');
    if (!Array.isArray(stored)) return [];
    return stored.flatMap((entry: { id?: unknown; quantity?: unknown; product?: Partial<MenuProduct> }) => {
      if (typeof entry?.id !== 'string' || !Number.isInteger(entry.quantity) || Number(entry.quantity) < 1 || Number(entry.quantity) > 20) {
        return [];
      }
      const bundledProduct = menuProducts.find((item) => item.id === entry.id);
      const snapshot = entry.product;
      const product = bundledProduct ?? (
        snapshot && snapshot.id === entry.id && typeof snapshot.name === 'string' &&
        typeof snapshot.description === 'string' && typeof snapshot.price === 'number' &&
        typeof snapshot.category === 'string' && typeof snapshot.kind === 'string'
          ? snapshot as MenuProduct
          : null
      );
      return product ? [{ ...product, quantity: Number(entry.quantity) }] : [];
    });
  } catch {
    return [];
  }
};
const sanaaBoundaryCollection = sanaaBoundary as unknown as FeatureCollection<Polygon | MultiPolygon>;
const sanaaBoundaryFeature = sanaaBoundaryCollection.features[0] as Feature<Polygon | MultiPolygon> | undefined;
const sanaaBoundaryGeoJson = sanaaBoundaryCollection as unknown as GeoJsonObject;
const sanaaBoundaryBounds = sanaaBoundaryFeature ? geoJSON(sanaaBoundaryFeature as GeoJsonObject).getBounds() : null;
const sanaaBoundaryCenter = sanaaBoundaryBounds?.getCenter();
const isBoundaryReady = Boolean(
  sanaaBoundaryFeature &&
  (sanaaBoundaryFeature.geometry.type === 'Polygon' || sanaaBoundaryFeature.geometry.type === 'MultiPolygon') &&
  sanaaBoundaryBounds?.isValid(),
);

function BrandMark() {
  return (
    <div className="brand-mark" aria-hidden="true">
      <Flame size={21} strokeWidth={2.2} />
    </div>
  );
}

function CategoryArt({
  category,
  compact = false,
  photo = false,
  onOpenImage,
  imageUrl,
}: {
  category: MenuCategory;
  compact?: boolean;
  photo?: boolean;
  onOpenImage?: () => void;
  imageUrl?: string;
}) {
  const categoryData = categories.find((item) => item.id === category);
  const Icon = categoryData?.icon ?? Utensils;
  if (photo && categoryData) {
    const image = (
      <div className={`menu-art ${categoryIconClasses[category]} ${compact ? 'menu-art--compact' : ''} menu-art--photo`}>
        <img
          src={imageUrl || getCategoryImageUrl(category)}
          alt={`صورة ${categoryData.name}`}
          loading="lazy"
          decoding="async"
          onError={(event) => {
            const fallback = getCategoryImageUrl(category);
            if (event.currentTarget.src !== new URL(fallback, window.location.href).href) event.currentTarget.src = fallback;
          }}
        />
      </div>
    );
    if (onOpenImage) {
      return (
        <button
          type="button"
          className="image-button"
          onClick={onOpenImage}
          aria-label={`تكبير صورة ${categoryData.name}`}
        >
          {image}
        </button>
      );
    }
    return image;
  }

  return (
    <div className={`menu-art ${categoryIconClasses[category]} ${compact ? 'menu-art--compact' : ''}`} aria-hidden="true">
      <Icon size={compact ? 25 : 31} strokeWidth={1.7} />
      <span />
    </div>
  );
}

function ProductArt({ kind }: { kind: ProductKind }) {
  if (kind === 'sauce') {
    return (
      <div className="product-art product-art--sauce" aria-hidden="true">
        <svg width="68" height="68" viewBox="0 0 100 100" fill="none">
          <ellipse cx="51" cy="77" rx="28" ry="8" fill="#AA5F33" opacity=".18" />
          <path d="M28 38h44v32c0 6-5 11-11 11H39c-6 0-11-5-11-11V38Z" fill="#F5E7C4" stroke="#7C3D25" strokeWidth="3" />
          <path d="M25 37c0-6 5-10 10-10h30c6 0 10 4 10 10H25Z" fill="#7C3D25" />
          <path d="M37 29v-6h26v6" stroke="#7C3D25" strokeWidth="3" strokeLinecap="round" />
          <path d="M39 50c5-4 8 4 13 0s8 4 13 0" stroke="#D78743" strokeWidth="3" strokeLinecap="round" />
        </svg>
      </div>
    );
  }

  if (kind === 'meal') {
    return (
      <div className="product-art product-art--meal" aria-hidden="true">
        <svg width="84" height="78" viewBox="0 0 120 100" fill="none">
          <ellipse cx="60" cy="79" rx="45" ry="12" fill="#6C2D20" opacity=".25" />
          <path d="M18 50c0-14 19-24 42-24s42 10 42 24v17H18V50Z" fill="#F4D281" stroke="#7C3D25" strokeWidth="3" />
          <path d="M17 49c8 7 18 10 43 10s35-3 43-10" stroke="#C26935" strokeWidth="3" />
          <path d="M35 39c3-12 13-19 24-13 6-11 23-7 25 8 7 3 8 13 1 18H34c-7-3-6-12 1-13Z" fill="#D66D37" stroke="#7C3D25" strokeWidth="3" />
          <path d="m45 30 5 4m11-8 4 6m10-1 2 5m-31 9 6 2m16-2 6 2" stroke="#F6D47F" strokeWidth="3" strokeLinecap="round" />
          <path d="M27 68h66" stroke="#7C3D25" strokeWidth="3" strokeLinecap="round" />
        </svg>
      </div>
    );
  }

  if (kind === 'crispy') {
    return (
      <div className="product-art product-art--crispy" aria-hidden="true">
        <svg width="77" height="77" viewBox="0 0 110 110" fill="none">
          <ellipse cx="55" cy="82" rx="35" ry="11" fill="#89502B" opacity=".22" />
          <path d="M26 55c-1-16 12-31 28-31 7-9 22-5 23 8 14 3 18 19 9 29 3 16-11 27-26 25-18 4-34-11-34-31Z" fill="#D87936" stroke="#713521" strokeWidth="3" />
          <path d="M38 38c3-4 5 3 9-1s5 4 10 0 5 4 10 0m-27 18c4-4 6 3 11-1s7 4 12 0 5 4 10 0m-27 16c4-4 6 2 10-1s6 4 11 0" stroke="#F7D67E" strokeWidth="3" strokeLinecap="round" />
          <path d="M51 22c0-6 3-10 8-13m-1 15c4-4 8-5 12-4" stroke="#B85730" strokeWidth="3" strokeLinecap="round" />
        </svg>
      </div>
    );
  }

  return <CategoryArt category={kind as MenuCategory} compact />;
}

function MapBoundsController() {
  const map = useMap();

  useEffect(() => {
    if (sanaaBoundaryBounds) {
      map.fitBounds(sanaaBoundaryBounds, { padding: [18, 18] });
    }
  }, [map]);

  return null;
}

function DeliveryMap({ location }: { location: DeliveryLocation | null }) {
  if (!isBoundaryReady || !sanaaBoundaryBounds || !sanaaBoundaryCenter) {
    return <div className="map-error">تعذر تحميل حدود صنعاء للتحقق من موقعك.</div>;
  }

  return (
    <div className="delivery-map-wrap">
      <MapContainer
        center={[sanaaBoundaryCenter.lat, sanaaBoundaryCenter.lng]}
        zoom={11}
        scrollWheelZoom
        className="delivery-map"
        aria-label="خريطة حدود منطقة التوصيل في صنعاء"
      >
        <MapBoundsController />
        <TileLayer
          attribution="© OpenStreetMap contributors"
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <LeafletGeoJSON
          data={sanaaBoundaryGeoJson}
          pathOptions={{ color: '#c94b27', weight: 2, fillColor: '#e5a43e', fillOpacity: 0.14 }}
        />
        {location && (
          <CircleMarker
            center={[location.latitude, location.longitude]}
            radius={9}
            pathOptions={{ color: '#fffaf0', weight: 3, fillColor: '#c94b27', fillOpacity: 1 }}
          />
        )}
      </MapContainer>
      <div className="map-credit">الحدود الجغرافية: OpenStreetMap</div>
    </div>
  );
}

function LocationStep({
  customer,
  customerError,
  location,
  locationError,
  locationStatus,
  onCustomerChange,
  onLocate,
  onConfirm,
  onBack,
}: {
  customer: CustomerDetails;
  customerError: string;
  location: DeliveryLocation | null;
  locationError: string;
  locationStatus: LocationStatus;
  onCustomerChange: (field: keyof CustomerDetails, value: string) => void;
  onLocate: () => void;
  onConfirm: () => void;
  onBack: () => void;
}) {
  const isInside = locationStatus === 'inside' && location?.inside;
  const isLoading = locationStatus === 'loading';

  return (
    <section className="checkout-card location-card" id="location-step" aria-labelledby="location-title" data-testid="location-step">
      <div className="checkout-card-top">
        <span className="step-label">الخطوة ١ من ٢</span>
        <button type="button" className="back-step-button" onClick={onBack}>
          <ChevronLeft size={15} />
          العودة للسلة
        </button>
      </div>
      <h2 id="location-title">📍 تحديد موقع التوصيل</h2>
      <p className="checkout-intro">نحتاج موقعك الحالي للتأكد أن التوصيل متاح داخل مدينة صنعاء.</p>

      <div className="customer-form">
        <div className="form-field">
          <label htmlFor="customer-name">الاسم</label>
          <input id="customer-name" value={customer.name} onChange={(event) => onCustomerChange('name', event.target.value)} placeholder="اكتب اسمك" autoComplete="name" maxLength={100} />
        </div>
        <div className="form-field">
          <label htmlFor="customer-phone">رقم الهاتف</label>
          <input id="customer-phone" value={customer.phone} onChange={(event) => onCustomerChange('phone', event.target.value)} placeholder="77xxxxxxx" inputMode="tel" autoComplete="tel" maxLength={20} />
        </div>
        <div className="form-field form-field--full">
          <label htmlFor="customer-address">العنوان أو أقرب معلم <span>اختياري، لكن تحديد الموقع الدقيق مطلوب</span></label>
          <input id="customer-address" value={customer.address} onChange={(event) => onCustomerChange('address', event.target.value)} placeholder="الحي، الشارڡ أو أقرب معلم" autoComplete="street-address" maxLength={300} />
        </div>
        <div className="form-field form-field--full">
          <label htmlFor="customer-notes">ملاحظات <span>اختياري</span></label>
          <textarea id="customer-notes" value={customer.notes} onChange={(event) => onCustomerChange('notes', event.target.value)} placeholder="أي ملاحظة للمطعم أو المندوب" rows={2} maxLength={500} />
        </div>
      </div>
      {customerError && <p className="form-error" role="alert">{customerError}</p>}

      <button type="button" className="locate-button" onClick={onLocate} disabled={!isBoundaryReady || isLoading} data-testid="button-locate-current">
        <MapPin size={18} />
        {isLoading ? 'جارٍ تحديد موقعك...' : '📍 تحديد موقعي الحالي'}
      </button>

      <DeliveryMap location={location} />

      {locationStatus === 'inside' && (
        <div className="location-success" role="status" data-testid="status-location-inside">
          <Check size={18} />
          <div><strong>? موقعك داخل منطقة التوصيل</strong><span>يمكنك الآن تأكيد الموقع والمتابعة.</span></div>
        </div>
      )}
      {locationStatus === 'outside' && (
        <div className="location-error" role="alert" data-testid="status-location-outside">
          <MapPin size={18} />
          <span>⚠️ عذرًا، موقعك خارج منطقة التوصيل.<br />خدمة التوصيل متاحة داخل مدينة صنعاء فقط.</span>
        </div>
      )}
      {locationStatus === 'error' && locationError && <div className="location-error" role="alert" data-testid="status-location-error">{locationError}</div>}
      {locationStatus === 'boundary-error' && <div className="location-error" role="alert" data-testid="status-boundary-error">تعذر التحقق من منطقة التوصيل. حاول مرة أخرى.</div>}

      {location && (
        <div className="coordinates-box" data-testid="location-coordinates">
          <div><span>خط العرض</span><strong>{location.latitude.toFixed(6)}</strong></div>
          <div><span>خط الطول</span><strong>{location.longitude.toFixed(6)}</strong></div>
        </div>
      )}

      <button type="button" className="confirm-location-button" onClick={onConfirm} disabled={!isInside} data-testid="button-confirm-location">
        تأكيد الموقع والمتابعة
        <ArrowLeft size={17} />
      </button>
    </section>
  );
}

function OrderReview({
  customer,
  items,
  location,
  total,
  subtotal,
  delivery,
  orderNumber,
  isSending,
  sendError,
  canRetry,
  onSend,
  onBack,
}: {
  customer: CustomerDetails;
  items: CartItem[];
  location: DeliveryLocation;
  total: number;
  subtotal: number;
  delivery: number;
  orderNumber: number | null;
  isSending: boolean;
  sendError: string;
  canRetry: boolean;
  onSend: () => void;
  onBack: () => void;
}) {
  const googleMapsUrl = `https://www.google.com/maps?q=${location.latitude},${location.longitude}`;

  return (
    <section className="checkout-card review-card" id="order-summary-panel" aria-labelledby="review-title" data-testid="order-summary">
      <div className="checkout-card-top">
        <span className="step-label">الخطوة ٢ من ٢</span>
        <button type="button" className="back-step-button" onClick={onBack}>
          <ChevronLeft size={15} />
          تعديل الموقع
        </button>
      </div>
      <h2 id="review-title">ملخص الطلب</h2>
      <p className="checkout-intro">راجع تفاصيلߡ ثم أرسل الطلب مباشرة إلى المطعم.</p>

      <div className="review-block">
        <h3>👤 بيانات العميل</h3>
        <div className="review-details">
          <span>الاسم</span><strong>{customer.name}</strong>
          <span>رقم الهاتف</span><strong dir="ltr">{customer.phone}</strong>
          <span>العنوان</span><strong>{customer.address || 'لم يتم تحديد العنوان بعد'}</strong>
          <span>الملاحظات</span><strong>{customer.notes || 'لا توجد ملاحظات'}</strong>
        </div>
      </div>

      <div className="review-block">
        <h3>📦 المنتجات</h3>
        <div className="review-products">
          {items.map((item) => (
            <div key={item.id} className="review-product">
              <span>{item.name} <b>× {item.quantity}</b></span>
              <strong>{formatPrice(item.price * item.quantity)} ر.ي</strong>
            </div>
          ))}
        </div>
      </div>

      <div className="review-total">
        <span>المجموع الفرعي</span>
        <strong>{formatPrice(subtotal)} ر.ي</strong>
      </div>
      <div className="review-total review-total--delivery">
        <span>رسوم التوصيل</span>
        <strong>{formatPrice(delivery)} ر.ي</strong>
      </div>
      <div className="review-total review-total--grand">
        <span>💰 الإجمالي النهائي</span>
        <strong>{formatPrice(total)} ر.ي</strong>
      </div>


      <div className="review-block review-location">
        <h3>📍 موقع التوصيل</h3>
        {customer.address && <p className="review-address">{customer.address}</p>}
        <div className="review-coordinates">
          <span>Latitude: <b>{location.latitude.toFixed(6)}</b></span>
          <span>Longitude: <b>{location.longitude.toFixed(6)}</b></span>
        </div>
        <a href={googleMapsUrl} target="_blank" rel="noreferrer" className="map-link">🗺️ فتح الموقع في Google Maps <ArrowLeft size={14} /></a>
      </div>

      {sendError && (
        <div className="order-send-error" role="alert" data-testid="status-order-send-error">
          {sendError}
          {!canRetry && <span>للاستفسار اتصل بالمطعم على {SUPPORT_PHONE}.</span>}
        </div>
      )}
      <button
        type="button"
        onClick={onSend}
        disabled={isSending || items.length === 0 || Boolean(orderNumber)}
        aria-busy={isSending}
        className="telegram-button"
        data-testid="button-send-telegram"
      >
        
        {isSending ? 'جارٍ إرسال الطلب...' : canRetry ? 'إعادة محاولة الإرسال' : 'إرسال الطلب'}
        {!isSending && <ArrowLeft size={17} />}
      </button>
      
      <p className="checkout-contact">للاستفسار والتواصل: <a href={`tel:${SUPPORT_PHONE}`}>{SUPPORT_PHONE}</a></p>
    </section>
  );
}

function MenuCard({
  product,
  quantity,
  onAdd,
  onOpenImage,
}: {
  product: MenuProduct;
  quantity: number;
  onAdd: (product: MenuProduct) => void;
  onOpenImage: (category: MenuCategory) => void;
}) {
  return (
    <article className={`menu-card ${quantity > 0 ? 'menu-card--selected' : ''}`} data-testid={`card-menu-product-${product.id}`}>
      <div className="menu-card-top">
        <CategoryArt category={product.category} photo imageUrl={product.imageUrl} onOpenImage={() => onOpenImage(product.category)} />
        {quantity > 0 && <span className="menu-card-badge">{quantity} في السلة</span>}
      </div>
      <div className="menu-card-copy">
        <h4>{product.name}</h4>
        <p>{product.description}</p>
      </div>
      <div className="menu-card-bottom">
        <span className="menu-price" data-testid={`text-menu-price-${product.id}`}>
          {formatPrice(product.price)} <small>ر.ي</small>
        </span>
        <button
          type="button"
          className="add-button"
          onClick={() => onAdd(product)}
          aria-label={`إضافة ${product.name} إلى السلة`}
          data-testid={`button-add-${product.id}`}
        >
          <Plus size={15} strokeWidth={2.6} />
          أضف للسلة
        </button>
      </div>
    </article>
  );
}

function LoadingCart() {
  return (
    <div className="loading-state" aria-label="جاري تجهيز السلة" data-testid="status-loading-cart">
      <div className="skeleton skeleton-heading" />
      <div className="skeleton-row"><div className="skeleton skeleton-art" /><div className="skeleton-copy"><div className="skeleton skeleton-line wide" /><div className="skeleton skeleton-line" /><div className="skeleton skeleton-line short" /></div></div>
      <div className="skeleton-row"><div className="skeleton skeleton-art" /><div className="skeleton-copy"><div className="skeleton skeleton-line wide" /><div className="skeleton skeleton-line" /><div className="skeleton skeleton-line short" /></div></div>
    </div>
  );
}

function CartItemRow({
  item,
  onChangeQuantity,
  onRemove,
}: {
  item: CartItem;
  onChangeQuantity: (id: string, amount: number) => void;
  onRemove: (id: string) => void;
}) {
  return (
    <article className="cart-item" data-testid={`card-cart-item-${item.id}`}>
      <CategoryArt category={item.category} compact photo imageUrl={item.imageUrl} />
      <div className="item-copy">
        <h3 className="item-name" data-testid={`text-product-name-${item.id}`}>{item.name}</h3>
        <p className="item-description">{item.description}</p>
        <span className="unit-price" data-testid={`text-unit-price-${item.id}`}>{formatPrice(item.price)} ر.ي / للقطعة</span>
      </div>
      <div className="item-end">
        <span className="line-price" data-testid={`text-line-price-${item.id}`}>{formatPrice(item.price * item.quantity)} ر.ي</span>
        <div className="quantity-control" aria-label={`كمية ${item.name}`}>
          <button
            type="button"
            className="quantity-button"
            onClick={() => item.quantity <= 1 ? onRemove(item.id) : onChangeQuantity(item.id, -1)}
            aria-label={item.quantity <= 1 ? `حذف ${item.name}` : `إنقاص كمية ${item.name}`}
            data-testid={`button-decrease-${item.id}`}
          >
            <Minus size={14} strokeWidth={2.5} />
          </button>
          <span className="quantity-value" data-testid={`text-quantity-${item.id}`}>{item.quantity}</span>
          <button
            type="button"
            className="quantity-button"
            onClick={() => onChangeQuantity(item.id, 1)}
            aria-label={`زيادة كمية ${item.name}`}
            data-testid={`button-increase-${item.id}`}
          >
            <Plus size={14} strokeWidth={2.5} />
          </button>
        </div>
        <button type="button" className="remove-button" onClick={() => onRemove(item.id)} aria-label={`حذف ${item.name}`} data-testid={`button-remove-${item.id}`}>
          <Trash2 size={15} strokeWidth={1.8} />
          <span>حذف</span>
        </button>
      </div>
    </article>
  );
}

function MenuSection({
  category,
  products,
  cartQuantities,
  onAdd,
  onOpenImage,
}: {
  category: Category;
  products: MenuProduct[];
  cartQuantities: Map<string, number>;
  onAdd: (product: MenuProduct) => void;
  onOpenImage: (category: MenuCategory) => void;
}) {
  const Icon = category.icon;
  return (
    <section className="menu-category" id={`category-${category.id}`} aria-labelledby={`category-title-${category.id}`}>
      <div className="category-heading">
        <div className="category-heading-main">
          <div className="category-heading-icon"><Icon size={19} strokeWidth={1.8} /></div>
          <div>
            <h3 id={`category-title-${category.id}`}>{category.name}</h3>
            <p>{category.description}</p>
          </div>
        </div>
        <span className="category-count">{products.length} منتجات</span>
      </div>
      <div className="menu-grid">
        {products.map((product) => (
          <MenuCard key={product.id} product={product} quantity={cartQuantities.get(product.id) ?? 0} onAdd={onAdd} onOpenImage={onOpenImage} />
        ))}
      </div>
    </section>
  );
}

function Home() {
  const [items, setItems] = useState<CartItem[]>(restoreCart);
  const [storefrontProducts, setStorefrontProducts] = useState<MenuProduct[]>(menuProducts);
  const [isLoading, setIsLoading] = useState(true);
  const [checkoutStep, setCheckoutStep] = useState<CheckoutStep>('cart');
  const [locationStatus, setLocationStatus] = useState<LocationStatus>('idle');
  const [locationError, setLocationError] = useState('');
  const [deliveryLocation, setDeliveryLocation] = useState<DeliveryLocation | null>(null);
  const [customer, setCustomer] = useState<CustomerDetails>({ name: '', phone: '', address: '', notes: '' });
  const [customerError, setCustomerError] = useState('');
  const [notice, setNotice] = useState('');
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [installDismissed, setInstallDismissed] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<MenuCategory | null>(null);
  const [cartPulse, setCartPulse] = useState(false);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [orderNumber, setOrderNumber] = useState<number | null>(null);
  const [orderSucceeded, setOrderSucceeded] = useState(false);
  const [trackedOrder, setTrackedOrder] = useState<TrackedOrder | null>(null);
  const [isOrderSummaryExpanded, setIsOrderSummaryExpanded] = useState(false);
  const [isSendingOrder, setIsSendingOrder] = useState(false);
  const [sendError, setSendError] = useState('');
  const [canRetry, setCanRetry] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [imagePreviewCategory, setImagePreviewCategory] = useState<MenuCategory | null>(null);
  const pendingSubmissionId = useRef<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setIsLoading(false), 430);
    return () => window.clearTimeout(timer);
  }, []);

  // Products managed in the admin panel become the live customer menu.
  // Keep the bundled catalog as a safe fallback if the API/database is unavailable.
  useEffect(() => {
    let cancelled = false;
    fetch('/api/products')
      .then((response) => { if (!response.ok) throw new Error('menu unavailable'); return response.json(); })
      .then((data: { products?: Array<{ id: number; name: string; category: string; description: string; price: number; imageUrl?: string }> }) => {
        if (cancelled || !Array.isArray(data.products) || data.products.length === 0) return;
        const categoryMap: Record<string, MenuCategory> = { 'البروست':'broast', 'الشواية':'grill', 'الشاورما':'shawarma', 'الفلافل':'falafel', 'المقبلات':'snacks', 'البيتزا':'pizza', 'العصائر':'juice', 'المشروبات':'juice', 'البرجر':'burger' };
        const mapped = data.products.map((product) => ({
          id: String(product.id), name: product.name, price: Number(product.price),
          category: (categoryMap[product.category] || (['broast','grill','shawarma','falafel','snacks','pizza','juice','burger'].includes(product.category) ? product.category : 'broast')) as MenuCategory,
          kind: 'meal' as ProductKind, description: product.description || '', imageUrl: product.imageUrl || undefined,
        }));
        setStorefrontProducts(mapped);
      })
      .catch(() => { /* Preserve the original bundled menu on API failure. */ });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(items.map((item) => ({
        id: item.id,
        quantity: item.quantity,
        product: {
          id: item.id,
          name: item.name,
          description: item.description,
          price: item.price,
          category: item.category,
          kind: item.kind,
          imageUrl: item.imageUrl,
        },
      }))));
    } catch {
      // The cart remains usable for this visit when browser storage is unavailable.
    }
  }, [items]);

  useEffect(() => {
    const handleBeforeInstall = (event: Event) => {
      event.preventDefault();
      setInstallEvent(event as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
    };
  }, []);

  useEffect(() => {
    document.body.style.overflow = isCartOpen ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [isCartOpen]);

  // Keep the customer tracking screen synchronized with the kitchen status.
  // The order number is paired with the customer's phone for a private lookup.
  useEffect(() => {
    if (!orderSucceeded || !trackedOrder) return;
    let cancelled = false;

    const refreshOrderStatus = async () => {
      try {
        const query = new URLSearchParams({ phone: trackedOrder.customer.phone.trim() });
        const response = await fetch(
          `/api/orders/${trackedOrder.orderNumber}/status?${query.toString()}`,
          { cache: 'no-store' },
        );
        if (!response.ok) return;
        const result = await response.json() as { status?: TrackedOrder['status'] };
        if (!cancelled && result.status && ['received', 'preparing', 'ready', 'sending', 'delivered', 'cancelled'].includes(result.status)) {
          setTrackedOrder((current) => current && current.orderNumber === trackedOrder.orderNumber
            ? { ...current, status: result.status! }
            : current);
        }
      } catch {
        // Keep the last known status visible if the network is temporarily unavailable.
      }
    };

    void refreshOrderStatus();
    const timer = window.setInterval(() => void refreshOrderStatus(), 5000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [orderSucceeded, trackedOrder?.orderNumber, trackedOrder?.customer.phone]);

  const cartQuantities = useMemo(() => new Map(items.map((item) => [item.id, item.quantity])), [items]);
  const totalItems = useMemo(() => items.reduce((sum, item) => sum + item.quantity, 0), [items]);
  const subtotal = useMemo(() => items.reduce((sum, item) => sum + item.price * item.quantity, 0), [items]);
  const delivery = items.length > 0 ? 500 : 0;
  const total = subtotal + delivery;

  const clearSubmissionState = () => {
    pendingSubmissionId.current = null;
    setSendError('');
    setCanRetry(false);
    try {
      window.localStorage.removeItem('aboud-broaster-pending-order-id');
    } catch {
      // The submission still works if browser storage is unavailable.
    }
  };

  const addToCart = (product: MenuProduct) => {
    clearSubmissionState();
    setOrderNumber(null);
    setItems((current) => {
      const existing = current.find((item) => item.id === product.id);
      if (existing) {
        return current.map((item) => item.id === product.id ? { ...item, quantity: Math.min(20, item.quantity + 1) } : item);
      }
      return [...current, { ...product, quantity: 1 }];
    });
    setNotice(`تمت إضافة ${product.name} إلى السلة`);
    setCartPulse(true);
    window.setTimeout(() => setCartPulse(false), 520);
  };

  const changeQuantity = (id: string, amount: number) => {
    clearSubmissionState();
    setOrderNumber(null);
    setItems((current) => current.map((item) => item.id === id ? { ...item, quantity: Math.min(20, Math.max(1, item.quantity + amount)) } : item));
  };

  const removeItem = (id: string) => {
    clearSubmissionState();
    setOrderNumber(null);
    const removed = items.find((item) => item.id === id);
    setItems((current) => current.filter((item) => item.id !== id));
    if (removed) setNotice(`تم حذف ${removed.name} من السلة`);
  };

  const clearCart = () => {
    clearSubmissionState();
    setOrderNumber(null);
    setItems([]);
    setNotice('تم تفريغ السلة');
  };

  const continueShopping = () => {
    setIsCartOpen(false);
    setSelectedCategory(null);
    setNotice('القائمة جاهزة لك — اختر ما تشتهيه ثم عد إلى سلتك');
    window.setTimeout(() => document.getElementById('menu-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0);
  };

  const openCategory = (categoryId: MenuCategory) => {
    setSelectedCategory(categoryId);
    window.setTimeout(() => document.getElementById('menu-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0);
  };

  const backToCategories = () => {
    setSelectedCategory(null);
    window.setTimeout(() => document.getElementById('menu-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0);
  };

  const handleCheckout = () => {
    if (items.length === 0) return;
    setIsCartOpen(false);
    setCheckoutStep('location');
    setLocationError('');
    setCustomerError('');
    setNotice('');
    window.setTimeout(() => document.getElementById('location-step')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0);
  };

  const handleCustomerChange = (field: keyof CustomerDetails, value: string) => {
    setCustomer((current) => ({ ...current, [field]: value }));
    if (field === 'name' || field === 'phone') setCustomerError('');
  };

  const locateCustomer = () => {
    if (!isBoundaryReady) {
      setLocationStatus('boundary-error');
      setLocationError('تعذر التحقق من منطقة التوصيل. حاول مرة أخرى.');
      return;
    }

    if (!navigator.geolocation) {
      setLocationStatus('error');
      setLocationError('الموقع الجغرافي غير متاح على هذا الجهاز.');
      return;
    }

    setLocationStatus('loading');
    setLocationError('');
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const latitude = position.coords.latitude;
        const longitude = position.coords.longitude;
        if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || !sanaaBoundaryFeature) {
          setLocationStatus('error');
          setLocationError('تعذر قراءة موقعك الحالي. حاول مرة أخرى.');
          return;
        }

        const customerPoint: Feature<Point> = {
          type: 'Feature',
          properties: {},
          geometry: { type: 'Point', coordinates: [longitude, latitude] },
        };
        const inside = booleanPointInPolygon(customerPoint, sanaaBoundaryFeature);
        setDeliveryLocation({ latitude, longitude, inside });
        setLocationStatus(inside ? 'inside' : 'outside');
      },
      (error) => {
        setLocationStatus('error');
        if (error.code === error.PERMISSION_DENIED) {
          setLocationError('لم يتم السماح بالوصول إلى الموقع. فعّل إذن الموقع ثم حاول مرة أخرى.');
        } else if (error.code === error.POSITION_UNAVAILABLE) {
          setLocationError('تعذر الحصول على إشارة GPS. تأكد من تفعيل الموقع وحاول مرة أخرى.');
        } else if (error.code === error.TIMEOUT) {
          setLocationError('استغرق تحديد الموقع وقتًا طويلًا. حاول مرة أخرى في مكان مفتوح.');
        } else {
          setLocationError('تعذر تحديد موقعك الحالي. حاول مرة أخرى.');
        }
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  };

  const confirmLocation = () => {
    if (locationStatus !== 'inside' || !deliveryLocation?.inside) return;
    if (customer.name.trim().length < 2 || !/^[0-9+()\-\s]{7,20}$/.test(customer.phone.trim())) {
      setCustomerError('أدخل اسمًا صحيحًا ورقم هاتف صالحًا قبل المتابعة.');
      return;
    }
    setCheckoutStep('summary');
    setNotice('تم تأكيد موقعك داخل منطقة التوصيل');
    window.setTimeout(() => document.getElementById('order-summary-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0);
  };

  const backToCart = () => {
    setCheckoutStep('cart');
    setIsCartOpen(true);
  };

  const backToLocation = () => {
    setCheckoutStep('location');
    window.setTimeout(() => document.getElementById('location-step')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0);
  };

  const installApp = async () => {
    if (!installEvent) return;
    await installEvent.prompt();
    await installEvent.userChoice;
    setInstallEvent(null);
  };

  const scrollToCart = () => {
    setCheckoutStep('cart');
    setIsCartOpen(true);
  };
  const scrollToMenu = () => {
    setIsCartOpen(false);
    setSelectedCategory(null);
    window.setTimeout(() => document.getElementById('menu-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0);
  };
  const sendOrderToTelegram = async () => {
    if (isSendingOrder || items.length === 0 || !deliveryLocation?.inside) return;
    setSendError('');
    setCanRetry(false);

    let idempotencyKey = pendingSubmissionId.current;
    if (!idempotencyKey) {
      try {
        idempotencyKey = window.localStorage.getItem('aboud-broaster-pending-order-id');
      } catch {
        idempotencyKey = null;
      }
      if (!idempotencyKey) {
        idempotencyKey = window.crypto.randomUUID();
        try {
          window.localStorage.setItem('aboud-broaster-pending-order-id', idempotencyKey);
        } catch {
          // The in-memory key still prevents double submissions during this visit.
        }
      }
      pendingSubmissionId.current = idempotencyKey;
    }

    setIsSendingOrder(true);
    try {
      const result = await createOrder({
        idempotencyKey,
        customer: {
          name: customer.name.trim(),
          phone: customer.phone.trim(),
          address: customer.address.trim(),
          notes: customer.notes.trim(),
        },
        location: {
          latitude: deliveryLocation.latitude,
          longitude: deliveryLocation.longitude,
        },
        items: items.map((item) => ({ productId: item.id, quantity: item.quantity })),
      });
      setOrderNumber(result.orderNumber);
      setTrackedOrder({
        orderNumber: result.orderNumber,
        customer: { ...customer },
        items: items.map((item) => ({ ...item })),
        location: { ...deliveryLocation },
        subtotal,
        delivery,
        total,
        createdAt: new Date().toISOString(),
        status: 'received',
      });
      setIsOrderSummaryExpanded(false);
      setOrderSucceeded(true);
      setItems([]);
      setCheckoutStep('cart');
      setIsCartOpen(false);
      setDeliveryLocation(null);
      setLocationStatus('idle');
      pendingSubmissionId.current = null;
      try {
        window.localStorage.removeItem('aboud-broaster-pending-order-id');
      } catch {
        // The sent-order confirmation is already stored in component state.
      }
    } catch (error) {
      const status = (error as { status?: number } | null)?.status;
      if (status === 502) {
        setSendError('ط±ظپط¶ Telegram ط§ط³طھظ„ط§ظ… ط§ظ„ط±ط³ط§ظ„ط©طŒ ظ„ط°ظ„ظƒ ظ„ظ… ظٹطھظ… طھط£ظƒظٹط¯ ط§ظ„ط·ظ„ط¨. ظٹظ…ظƒظ†ظƒ ط¥ط¹ط§ط¯ط© ط§ظ„ظ…طط§ظˆظ„ط©.');
        setCanRetry(true);
      } else {
        setSendError('تعذر تأكيد وصول الطلب. لا تعِد إرساله قبل التأكد من المطعم.');
        setCanRetry(false);
      }
    } finally {
      setIsSendingOrder(false);
    }
  };

  const finishOrderSuccess = () => {
    setOrderSucceeded(false);
    setTrackedOrder(null);
    setIsOrderSummaryExpanded(false);
    setOrderNumber(null);
    setCustomer({ name: '', phone: '', address: '', notes: '' });
    setDeliveryLocation(null);
    setLocationStatus('idle');
    setCheckoutStep('cart');
    setSearchQuery('');
    setSelectedCategory(null);
    setNotice('');
    window.setTimeout(() => document.getElementById('menu-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0);
  };

  const normalizedSearch = searchQuery.trim().toLocaleLowerCase('ar');
  const searchResults = useMemo(
    () => normalizedSearch
      ? storefrontProducts.filter((product) => `${product.name} ${product.description}`.toLocaleLowerCase('ar').includes(normalizedSearch))
      : [],
    [normalizedSearch],
  );

  return (
    <div className="app-shell" dir="rtl">
      <style>{`
        .app-shell{--aboud-ink:#211812;--aboud-red:#a92f1d;--aboud-orange:#e16a2d;--aboud-cream:#fff8ed;--aboud-muted:#8b786b;background:#fbf8f3;color:var(--aboud-ink)}
        .topbar{background:rgba(255,251,245,.9)!important;border-bottom:1px solid rgba(87,53,32,.09)!important;backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px)}
        .topbar-inner{min-height:76px!important}.brand-mark{background:linear-gradient(145deg,#bd3b22,#762315)!important;box-shadow:0 8px 22px #9d321d35!important;border-radius:16px!important}.brand-arabic{font-weight:900!important;letter-spacing:-.04em}.topbar-link{font-weight:800!important}
        .premium-hero{position:relative;isolation:isolate;overflow:hidden;display:grid;grid-template-columns:1.04fr .96fr;align-items:center;min-height:480px;margin:34px 0 42px;padding:54px 6.2%;border-radius:34px;background:radial-gradient(circle at 78% 40%,#8b301f 0,#4b1e17 35%,#241713 76%);color:#fffaf2;box-shadow:0 28px 70px rgba(63,31,19,.18)}
        .premium-hero:before{content:"";position:absolute;inset:0;z-index:-1;opacity:.14;background-image:radial-gradient(#f4d5a2 1px,transparent 1px);background-size:22px 22px;mask-image:linear-gradient(90deg,transparent,#000)}
        .premium-hero-copy{position:relative;z-index:2;max-width:590px}.premium-hero-badge{display:inline-flex;align-items:center;gap:8px;padding:9px 14px;border:1px solid #ffffff35;border-radius:99px;background:#ffffff12;color:#ffcf91;font-size:12px;font-weight:800}.premium-hero-overline{margin:23px 0 10px;color:#e8a46b;font-size:11px;font-weight:900;letter-spacing:.22em;direction:ltr;text-align:right}.premium-hero h1{margin:0;color:#fffaf2;font-size:clamp(42px,5.5vw,72px);line-height:1.13;font-weight:950;letter-spacing:-.055em}.premium-hero h1 em{color:#f4b36e;font-style:normal}.premium-hero-description{max-width:460px;margin:20px 0 24px;color:#f2dfcf;font-size:16px;line-height:1.9}.premium-hero-actions{display:flex;align-items:center;gap:20px;flex-wrap:wrap}.premium-hero-cta{display:inline-flex;align-items:center;gap:12px;padding:15px 22px;border:0;border-radius:14px;background:linear-gradient(135deg,#ffc477,#e88a42);color:#35190f;font:inherit;font-weight:900;cursor:pointer;box-shadow:0 10px 28px #e98a4240;transition:transform .2s,box-shadow .2s}.premium-hero-cta:hover{transform:translateY(-3px);box-shadow:0 15px 32px #e98a4255}.premium-hero-delivery{display:inline-flex;align-items:center;gap:7px;color:#f4dfca;font-size:13px;font-weight:700}.premium-hero-stats{display:flex;gap:30px;margin-top:38px;padding-top:22px;border-top:1px solid #ffffff25}.premium-hero-stats span{display:grid;gap:4px}.premium-hero-stats strong{font-size:15px;color:#ffcf91}.premium-hero-stats small{font-size:11px;color:#d9c5b5}.premium-hero-visual{position:relative;display:grid;place-items:center;min-height:330px}.premium-hero-glow{position:absolute;width:min(35vw,370px);aspect-ratio:1;border-radius:50%;background:radial-gradient(circle,#f2a14e70,#e66d3020 58%,transparent 72%);filter:blur(8px)}.premium-hero-visual img{position:relative;width:min(100%,430px);height:350px;object-fit:cover;border:8px solid #fff2df;border-radius:48% 48% 42% 42%;transform:rotate(-5deg);box-shadow:0 28px 55px #10080580}.premium-hero-stamp{position:absolute;bottom:28px;left:3%;display:grid;gap:2px;padding:13px 17px;border:1px solid #ffffff55;border-radius:13px;background:#2b1712d9;transform:rotate(-7deg);box-shadow:0 10px 24px #0005}.premium-hero-stamp b{font-size:17px;letter-spacing:.12em}.premium-hero-stamp small{font-size:8px;letter-spacing:.16em;color:#f4b36e}.premium-hero-bottom{position:absolute;bottom:17px;right:6.2%;left:6.2%;display:flex;justify-content:space-between;color:#d5b7a2;font-size:10px;font-weight:800;letter-spacing:.12em}.premium-hero-bottom span:last-child{direction:ltr}
        .intro{margin-bottom:28px!important;padding:24px 28px!important;border:1px solid #eadfd2!important;border-radius:22px!important;background:linear-gradient(120deg,#fffdf9,#fff5e8)!important;box-shadow:0 12px 35px #59351b0a}.page-title{font-weight:950!important;letter-spacing:-.045em}.intro-order-button{border-radius:12px!important;font-weight:900!important}
        .menu-section{padding-top:12px}.menu-heading{align-items:end!important}.menu-title{font-weight:950!important;letter-spacing:-.04em}.section-kicker{color:#b04427!important;font-weight:900!important;letter-spacing:.08em}.menu-search{border:1px solid #e9ded1!important;border-radius:16px!important;background:#fff!important;box-shadow:0 8px 24px #4a2a1709}.category-grid{gap:16px!important}.category-tile{position:relative;overflow:hidden;border:1px solid #eee2d5!important;border-radius:20px!important;background:linear-gradient(145deg,#fff,#fff9f1)!important;box-shadow:0 8px 22px #4a2a1709!important;transition:transform .22s,border-color .22s,box-shadow .22s!important}.category-tile:hover{transform:translateY(-5px);border-color:#e5b18d!important;box-shadow:0 16px 30px #4a2a1717!important}.category-tile-icon{overflow:hidden;border-radius:15px!important;background:#f5e8d7!important}.category-tile-icon img{transition:transform .4s!important}.category-tile:hover .category-tile-icon img{transform:scale(1.08)}.category-tile-copy strong{font-weight:900!important}.category-tile-meta{color:#b04427!important;font-weight:800!important}
        .menu-card{overflow:hidden;border:1px solid #eee2d5!important;border-radius:20px!important;background:#fff!important;box-shadow:0 8px 24px #4a2a170b!important;transition:transform .22s,box-shadow .22s!important}.menu-card:hover{transform:translateY(-4px);box-shadow:0 18px 34px #4a2a1718!important}.menu-card-top{overflow:hidden}.menu-art--photo img{transition:transform .45s!important}.menu-card:hover .menu-art--photo img{transform:scale(1.06)}.menu-price{color:#a63220!important;font-weight:950!important}.add-button{border-radius:11px!important;font-weight:900!important}.floating-cart{border:1px solid #ffffff35!important;box-shadow:0 15px 38px #4b1e1760!important}
        .site-footer{margin-top:60px!important;background:#261713!important;color:#f8e7d6!important}.site-footer a{color:#f4b36e!important}
        @media(max-width:760px){.premium-hero{grid-template-columns:1fr;min-height:0;margin:18px 0 28px;padding:32px 24px 54px;border-radius:24px}.premium-hero-copy{order:1}.premium-hero-visual{order:0;min-height:230px;margin-bottom:14px}.premium-hero-visual img{width:min(78%,300px);height:220px}.premium-hero-glow{width:260px}.premium-hero h1{font-size:clamp(39px,11vw,58px)}.premium-hero-description{font-size:14px}.premium-hero-stats{gap:15px;margin-top:25px}.premium-hero-stats small{font-size:9px}.premium-hero-stamp{bottom:5px;left:2%;padding:9px 12px}.premium-hero-bottom{bottom:13px}.intro{padding:18px!important;border-radius:17px!important}.topbar-inner{min-height:66px!important}}
        @media(prefers-reduced-motion:reduce){.premium-hero-cta,.category-tile,.menu-card,.menu-art--photo img{transition:none!important}}

        /* Menu and cart refinement */
        .menu-section{scroll-margin-top:96px}
        .menu-heading{display:flex;justify-content:space-between;gap:18px;margin-bottom:22px}
        .menu-heading-meta{display:flex;align-items:center;gap:8px;color:#8b786b;font-weight:800}
        .menu-heading-meta span{padding:8px 13px;border:1px solid #eadfd2;border-radius:999px;background:#fffaf3}
        .menu-search{min-height:62px;padding:0 20px;display:flex;align-items:center;gap:12px}
        .menu-search input{min-width:0;flex:1;font:inherit;font-size:16px}
        .category-grid{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:14px!important}
        .category-tile{min-height:148px!important;padding:18px!important;display:grid!important;grid-template-columns:82px minmax(0,1fr) auto!important;grid-template-rows:1fr auto!important;align-items:center!important;column-gap:16px!important;text-align:right!important}
        .category-tile-icon{grid-column:1;grid-row:1/3;width:82px!important;height:82px!important;border-radius:18px!important}
        .category-tile-icon img{width:100%;height:100%;object-fit:cover}
        .category-tile-copy{grid-column:2;grid-row:1;min-width:0;display:grid;gap:7px}
        .category-tile-copy strong{font-size:20px!important;line-height:1.35}
        .category-tile-copy small{font-size:13px!important;line-height:1.6;color:#887568}
        .category-tile-meta{grid-column:2;grid-row:2;justify-self:start;margin-top:8px;font-size:12px}
        .category-tile-arrow{grid-column:3;grid-row:1/3;color:#b63b22}
        .selected-category-view{margin-top:16px}
        .all-categories-button{display:inline-flex;align-items:center;gap:9px;margin:0 0 18px;padding:11px 16px;border:1px solid #ead8c8;border-radius:12px;background:#fffaf4;color:#96331f;font:inherit;font-weight:850;cursor:pointer}
        .menu-category{padding:20px;border:1px solid #eee2d5;border-radius:24px;background:linear-gradient(150deg,#fffefa,#fff8ef);box-shadow:0 12px 30px #4a2a1708}
        .category-heading{margin-bottom:18px}
        .menu-grid{display:grid!important;grid-template-columns:repeat(3,minmax(0,1fr))!important;gap:16px!important}
        .menu-card{display:flex;flex-direction:column;min-width:0}
        .menu-card-top{position:relative}
        .menu-card-top .menu-art{width:100%;height:168px;min-height:168px}
        .menu-card-top .menu-art img{width:100%;height:100%;object-fit:cover}
        .menu-card-copy{padding:15px 16px 8px}
        .menu-card-copy h4{font-size:17px;line-height:1.45}
        .menu-card-copy p{min-height:42px;font-size:12px;line-height:1.7;color:#887568}
        .menu-card-bottom{margin-top:auto;padding:12px 16px 16px;display:flex;align-items:center;justify-content:space-between;gap:10px}
        .add-button{min-height:40px;padding:0 13px;white-space:nowrap}
        .cart-overlay{z-index:1000}
        .cart-overlay-backdrop{background:rgba(28,17,12,.62)!important;backdrop-filter:blur(5px)}
        .cart-drawer{width:min(1120px,calc(100vw - 36px))!important;max-height:min(90vh,900px)!important;margin:5vh auto!important;overflow:auto!important;border:1px solid #ead9c8!important;border-radius:26px!important;background:#fffaf4!important;box-shadow:0 28px 90px #160b0880!important;overscroll-behavior:contain}
        .cart-drawer-header{position:sticky;top:0;z-index:5;display:flex;align-items:center;justify-content:space-between;gap:14px;padding:18px 24px!important;background:rgba(255,250,244,.96)!important;border-bottom:1px solid #eee2d5;backdrop-filter:blur(14px)}
        .cart-drawer-header>span{font-size:17px;font-weight:900;color:#2b1a13}
        .drawer-close-button{border-radius:11px!important}
        .cart-overlay-grid{display:grid!important;grid-template-columns:minmax(0,1.55fr) minmax(280px,.8fr)!important;gap:22px!important;padding:22px!important;align-items:start!important}
        .cart-panel,.summary-card{border:1px solid #eee2d5!important;border-radius:20px!important;background:#fff!important;box-shadow:0 10px 28px #4a2a1708!important}
        .cart-panel{padding:20px!important;min-width:0}
        .panel-heading{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:18px}
        .panel-title{font-size:23px!important;font-weight:950!important}
        .items-count{padding:6px 10px;border-radius:999px;background:#fff1e4;color:#a53b22;font-size:12px;font-weight:900}
        .cart-item{display:grid!important;grid-template-columns:86px minmax(0,1fr) auto!important;gap:14px!important;align-items:center!important;padding:15px 0!important;border-bottom:1px solid #f0e7de!important}
        .cart-item:last-child{border-bottom:0!important}
        .cart-item>.menu-art{width:86px!important;height:86px!important;border-radius:16px!important;overflow:hidden}
        .cart-item>.menu-art img{width:100%;height:100%;object-fit:cover}
        .item-name{font-size:16px!important;font-weight:900!important}
        .item-description{font-size:12px!important;color:#8b786b!important;line-height:1.5}
        .unit-price{font-size:12px!important;color:#a13a23!important;font-weight:800}
        .item-end{display:grid;justify-items:end;gap:9px}
        .line-price{font-size:14px!important;font-weight:950!important;color:#2b1a13}
        .quantity-control{display:flex;align-items:center;gap:10px;padding:4px;border:1px solid #eadfd2;border-radius:999px;background:#fffaf4}
        .quantity-button{width:30px!important;height:30px!important;border-radius:50%!important;background:#a93420!important;color:white!important}
        .quantity-value{min-width:18px;text-align:center;font-weight:900}
        .remove-button{font-size:11px!important;color:#a14b3a!important}
        .summary-card{position:sticky;top:84px;padding:20px!important}
        .summary-title{font-size:18px!important;font-weight:950!important}
        .summary-rows{padding:16px 0!important}
        .summary-row{padding:8px 0!important;font-size:13px!important}
        .summary-total{border-radius:15px!important;background:#fff4e7!important;padding:16px!important}
        .total-price{font-size:27px!important;color:#a63220!important;font-weight:950!important}
        .checkout-button{width:100%;min-height:52px;border-radius:13px!important;background:linear-gradient(135deg,#c94424,#9f2d1c)!important;box-shadow:0 9px 20px #a932202b!important;font-weight:950!important}
        .security-note,.summary-footnote{font-size:11px!important;line-height:1.7}
        .empty-state{padding:34px 16px!important}
        .empty-plate{width:76px!important;height:76px!important;border-radius:24px!important;background:#fff1e4!important;color:#a93420!important}
        .floating-cart-wrap{z-index:900!important;bottom:calc(14px + env(safe-area-inset-bottom))!important;left:50%!important;right:auto!important;width:min(560px,calc(100% - 28px))!important;transform:translateX(-50%)!important}
        .floating-cart{width:100%!important;min-height:76px!important;padding:11px 14px!important;border-radius:22px!important;background:linear-gradient(115deg,#321d16,#51291e)!important;display:grid!important;grid-template-columns:62px minmax(0,1fr) auto!important;gap:12px!important}
        .floating-cart-icon{width:54px!important;height:54px!important;border-radius:16px!important;background:#c94323!important}
        .floating-cart-copy{display:grid;gap:3px;text-align:right}
        .floating-cart-copy strong{font-size:16px!important}
        .floating-cart-copy span{font-size:12px!important;color:#e0c9b7!important}
        .floating-cart-total{font-size:17px!important;font-weight:950!important;color:#ffd078!important;white-space:nowrap}
        @media(max-width:900px){.menu-grid{grid-template-columns:repeat(2,minmax(0,1fr))!important}.cart-overlay-grid{grid-template-columns:1fr!important}.summary-card{position:static}}
        @media(max-width:620px){.category-grid{grid-template-columns:1fr!important;gap:10px!important}.category-tile{min-height:116px!important;padding:13px!important;grid-template-columns:70px minmax(0,1fr) auto!important;column-gap:12px!important}.category-tile-icon{width:70px!important;height:70px!important}.category-tile-copy strong{font-size:17px!important}.category-tile-copy small{font-size:11px!important}.menu-category{padding:14px;border-radius:18px}.menu-grid{grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:10px!important}.menu-card{border-radius:15px!important}.menu-card-top .menu-art{height:116px;min-height:116px}.menu-card-copy{padding:10px 11px 5px}.menu-card-copy h4{font-size:14px}.menu-card-copy p{font-size:11px;min-height:48px}.menu-card-bottom{padding:9px 10px 12px;align-items:stretch;flex-direction:column}.add-button{width:100%;justify-content:center;min-height:37px}.menu-price{font-size:15px}.cart-drawer{position:fixed!important;inset:auto 0 0!important;width:100%!important;max-height:92dvh!important;height:auto!important;margin:0!important;border-radius:24px 24px 0 0!important;border-bottom:0!important}.cart-drawer-header{padding:14px 16px!important}.cart-overlay-grid{padding:12px!important;gap:12px!important}.cart-panel,.summary-card{padding:14px!important;border-radius:16px!important}.cart-item{grid-template-columns:64px minmax(0,1fr) auto!important;gap:9px!important}.cart-item>.menu-art{width:64px!important;height:64px!important}.item-name{font-size:13px!important}.item-description{display:none}.unit-price{font-size:10px!important}.item-end{gap:6px}.line-price{font-size:12px!important}.quantity-control{gap:6px}.quantity-button{width:27px!important;height:27px!important}.floating-cart{min-height:68px!important;border-radius:18px!important;grid-template-columns:52px minmax(0,1fr) auto!important}.floating-cart-icon{width:46px!important;height:46px!important}.floating-cart-copy strong{font-size:14px!important}.floating-cart-total{font-size:14px!important}.menu-heading{align-items:start!important}}
        @media(prefers-reduced-motion:reduce){.category-tile,.menu-card,.floating-cart{transition:none!important}}

        /* ABOUD 2027 — contemporary storefront refresh */
        .app-shell{--aboud-ink:#171717;--aboud-red:#e43d24;--aboud-orange:#ff7043;--aboud-cream:#fffaf6;--aboud-muted:#77716d;background:#f5f4f2!important;color:#171717!important;font-family:inherit}
        .topbar{background:rgba(255,255,255,.88)!important;border-bottom:1px solid #e9e7e4!important;box-shadow:0 5px 24px #17171708!important}
        .brand-mark{background:#e43d24!important;border-radius:13px!important;box-shadow:0 8px 20px #e43d2435!important}
        .premium-hero{min-height:430px!important;margin:26px 0 34px!important;padding:48px 5.5%!important;border-radius:28px!important;background:radial-gradient(ellipse at 78% 45%,#5b2920 0,#211b19 48%,#111 100%)!important;box-shadow:0 24px 60px #17171724!important}
        .premium-hero:before{opacity:.09!important}.premium-hero-badge{border-color:#ffffff28!important;background:#ffffff0d!important;color:#ffc3a8!important}
        .premium-hero-overline{color:#ff795d!important}.premium-hero h1{font-size:clamp(42px,5.4vw,70px)!important;letter-spacing:-.065em!important}
        .premium-hero h1 em{color:#ff6849!important}.premium-hero-description{color:#e4d8d3!important}
        .premium-hero-cta{background:#ef472b!important;color:#fff!important;border-radius:12px!important;box-shadow:0 12px 28px #ef472b40!important}
        .premium-hero-stats strong{color:#ff9a7e!important}.premium-hero-visual img{border:6px solid #ffffff18!important;border-radius:26px!important;transform:rotate(-3deg)!important;box-shadow:0 26px 60px #0009!important}
        .intro{border:1px solid #e9e5e1!important;border-radius:20px!important;background:#fff!important;box-shadow:0 8px 28px #17171708!important}
        .menu-section{padding:24px 0 70px!important;scroll-margin-top:90px}
        .menu-heading{margin-bottom:24px!important;align-items:center!important}
        .section-kicker{display:inline-flex!important;align-items:center;gap:8px;color:#e43d24!important;font-size:12px!important;font-weight:950!important;letter-spacing:.04em!important}
        .menu-title{margin-top:8px!important;font-size:clamp(28px,3.4vw,42px)!important;line-height:1.2!important;letter-spacing:-.055em!important;color:#171717!important}
        .menu-heading-meta span{background:#fff!important;border:1px solid #e8e5e2!important;border-radius:999px!important;color:#57514d!important;padding:9px 15px!important;font-size:12px!important}
        .menu-search{min-height:58px!important;border:1px solid #e7e3df!important;border-radius:14px!important;background:#fff!important;box-shadow:0 6px 20px #17171706!important;padding:0 18px!important}
        .menu-search:focus-within{border-color:#ed806c!important;box-shadow:0 0 0 4px #e43d2410!important}
        .category-grid{grid-template-columns:repeat(3,minmax(0,1fr))!important;gap:14px!important}
        .category-tile{min-height:142px!important;position:relative!important;display:grid!important;grid-template-columns:92px minmax(0,1fr) 18px!important;grid-template-rows:1fr auto!important;gap:4px 14px!important;padding:16px!important;border:1px solid #e9e5e1!important;border-radius:18px!important;background:#fff!important;box-shadow:0 5px 18px #17171706!important;text-align:right!important;transition:transform .2s,border-color .2s,box-shadow .2s!important}
        .category-tile:hover{transform:translateY(-4px)!important;border-color:#f0a18f!important;box-shadow:0 16px 30px #17171710!important}
        .category-tile-icon{grid-column:1;grid-row:1/3;width:92px!important;height:104px!important;border-radius:13px!important;background:#f3eeea!important}
        .category-tile-icon img{width:100%!important;height:100%!important;object-fit:cover!important}
        .category-tile-copy{grid-column:2;grid-row:1;align-self:end;gap:5px!important}
        .category-tile-copy strong{font-size:17px!important;font-weight:950!important;color:#211d1a!important}
        .category-tile-copy small{font-size:11px!important;line-height:1.6!important;color:#8a817b!important}
        .category-tile-meta{grid-column:2;grid-row:2;justify-self:start;margin:5px 0 0!important;color:#e43d24!important;font-size:11px!important;font-weight:900!important}
        .category-tile-arrow{grid-column:3;grid-row:1/3;align-self:center;color:#e43d24!important}
        .selected-category-view{margin-top:22px!important}.all-categories-button{border:1px solid #e8e3df!important;border-radius:11px!important;background:#fff!important;color:#e43d24!important}
        .menu-category{padding:22px!important;border:1px solid #e9e5e1!important;border-radius:20px!important;background:#fff!important;box-shadow:0 8px 26px #17171707!important}
        .menu-grid{grid-template-columns:repeat(3,minmax(0,1fr))!important;gap:17px!important}
        .menu-card{border:1px solid #ece8e4!important;border-radius:17px!important;background:#fff!important;box-shadow:0 5px 18px #17171708!important;transition:transform .22s,border-color .22s,box-shadow .22s!important}
        .menu-card:hover{transform:translateY(-5px)!important;border-color:#f0b2a4!important;box-shadow:0 18px 34px #17171712!important}
        .menu-card-top .menu-art{height:190px!important;min-height:190px!important;background:#f2eeeb!important}
        .menu-card-top .menu-art img{width:100%!important;height:100%!important;object-fit:cover!important}
        .menu-card-badge{border-radius:999px!important;background:#171717!important;color:#fff!important;font-size:10px!important}
        .menu-card-copy{padding:15px 16px 7px!important}.menu-card-copy h4{font-size:17px!important;font-weight:950!important;letter-spacing:-.02em!important;color:#211d1a!important}
        .menu-card-copy p{min-height:40px!important;color:#89817b!important;font-size:12px!important;line-height:1.7!important}
        .menu-card-bottom{padding:10px 16px 16px!important}.menu-price{color:#e43d24!important;font-size:17px!important;font-weight:950!important}
        .add-button{min-height:40px!important;padding:0 14px!important;border:0!important;border-radius:10px!important;background:#171717!important;color:#fff!important;font-size:12px!important;font-weight:900!important;transition:background .18s,transform .18s!important}
        .add-button:hover{background:#e43d24!important;transform:translateY(-1px)!important}
        .floating-cart-wrap{bottom:20px!important;width:min(440px,calc(100% - 28px))!important}
        .floating-cart{min-height:70px!important;padding:10px 13px!important;border:1px solid #ffffff25!important;border-radius:17px!important;background:#171717!important;box-shadow:0 16px 42px #0004!important}
        .floating-cart-icon{width:48px!important;height:48px!important;border-radius:13px!important;background:#e43d24!important;color:#fff!important}
        .floating-cart-copy strong{font-size:14px!important;color:#fff!important}.floating-cart-copy span{color:#c8c1bc!important}
        .floating-cart-total{color:#ff866d!important;font-size:16px!important}
        .cart-overlay{z-index:1000!important}.cart-overlay-backdrop{background:#111b!important;backdrop-filter:blur(9px)!important}
        .cart-drawer{width:min(1060px,calc(100vw - 32px))!important;max-height:min(88vh,860px)!important;margin:6vh auto!important;border:1px solid #e8e3df!important;border-radius:24px!important;background:#f7f6f4!important;box-shadow:0 30px 100px #0006!important}
        .cart-drawer-header{padding:18px 22px!important;background:#fff!important;border-bottom:1px solid #eeeae6!important}
        .cart-drawer-header>span{font-size:13px!important;color:#8a817b!important;font-weight:700!important}
        .drawer-close-button{border:1px solid #eee8e3!important;border-radius:10px!important;background:#fff!important}
        .cart-overlay-grid{grid-template-columns:minmax(0,1.45fr) minmax(290px,.8fr)!important;gap:16px!important;padding:18px!important}
        .cart-panel,.summary-card{border:1px solid #eae6e2!important;border-radius:18px!important;background:#fff!important;box-shadow:0 6px 22px #17171706!important}
        .cart-panel{padding:20px!important}.panel-title{font-size:22px!important;font-weight:950!important;letter-spacing:-.04em!important}
        .items-count{border-radius:999px!important;background:#fff0ec!important;color:#df4329!important;font-weight:900!important}
        .cart-item{padding:17px 0!important;border-bottom:1px solid #f0ece8!important}
        .cart-item>.menu-art{width:82px!important;height:82px!important;border-radius:13px!important}
        .item-name{font-size:15px!important;font-weight:900!important;color:#211d1a!important}.item-description{color:#8b837d!important}
        .line-price{font-size:14px!important;font-weight:950!important;color:#e43d24!important}
        .quantity-control{padding:4px!important;border:1px solid #eee8e3!important;border-radius:999px!important;background:#faf9f8!important}
        .quantity-button{width:29px!important;height:29px!important;border-radius:50%!important;background:#fff!important;color:#e43d24!important}
        .quantity-value{min-width:20px!important;font-weight:900!important}
        .remove-button{color:#a49a93!important;font-size:11px!important}
        .summary-card{position:sticky!important;top:12px!important;padding:20px!important;background:#171717!important;color:#fff!important;border:0!important}
        .summary-title{color:#fff!important;font-size:17px!important}.summary-icon{background:#e43d24!important;color:#fff!important;border-radius:11px!important}
        .summary-rows{border-color:#ffffff20!important}.summary-row{color:#c9c1bc!important}.summary-value{color:#fff!important;font-weight:800!important}
        .summary-total{border-color:#ffffff25!important}.total-label{color:#fff!important}.total-label small{color:#a9a19b!important}.total-price{color:#ff8067!important;font-size:27px!important;font-weight:950!important}
        .checkout-button{min-height:52px!important;border-radius:11px!important;background:#e94329!important;color:#fff!important;font-weight:950!important;box-shadow:0 10px 24px #e9432935!important}
        .checkout-button:hover{background:#ff5538!important}.security-note,.summary-footnote{color:#bdb5af!important}
        .empty-state{padding:35px 15px!important}.empty-plate{background:#fff0ec!important;color:#e43d24!important}
        @media(max-width:1050px){.category-grid{grid-template-columns:repeat(2,minmax(0,1fr))!important}.menu-grid{grid-template-columns:repeat(2,minmax(0,1fr))!important}}
        @media(max-width:700px){.premium-hero{margin:14px 0 22px!important;padding:26px 20px 48px!important;border-radius:20px!important}.premium-hero-visual img{border-radius:20px!important}.menu-section{padding:14px 0 90px!important}.menu-heading{align-items:flex-start!important}.menu-title{font-size:29px!important}.category-grid{grid-template-columns:1fr!important;gap:10px!important}.category-tile{min-height:112px!important;grid-template-columns:78px minmax(0,1fr) 16px!important;padding:12px!important;gap:4px 12px!important;border-radius:15px!important}.category-tile-icon{width:78px!important;height:84px!important}.category-tile-copy strong{font-size:15px!important}.category-tile-copy small{font-size:10px!important}.menu-grid{grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:10px!important}.menu-category{padding:12px!important;border-radius:15px!important}.menu-card{border-radius:13px!important}.menu-card-top .menu-art{height:120px!important;min-height:120px!important}.menu-card-copy{padding:10px 10px 4px!important}.menu-card-copy h4{font-size:13px!important}.menu-card-copy p{font-size:10px!important;min-height:42px!important}.menu-card-bottom{padding:8px 10px 11px!important;align-items:stretch!important;flex-direction:column!important;gap:8px!important}.menu-price{font-size:14px!important}.add-button{width:100%!important;min-height:36px!important;justify-content:center!important}.cart-drawer{position:fixed!important;inset:auto 0 0!important;width:100%!important;max-height:94dvh!important;height:auto!important;margin:0!important;border-radius:22px 22px 0 0!important}.cart-overlay-grid{grid-template-columns:1fr!important;padding:10px!important;gap:10px!important}.cart-panel{padding:13px!important}.summary-card{position:static!important;padding:16px!important}.cart-item{grid-template-columns:58px minmax(0,1fr) auto!important;gap:8px!important}.cart-item>.menu-art{width:58px!important;height:58px!important}.item-name{font-size:12px!important}.item-description{display:none!important}.unit-price{font-size:10px!important}.item-end{gap:5px!important}.line-price{font-size:11px!important}.quantity-button{width:25px!important;height:25px!important}.remove-button span{display:none!important}.floating-cart-wrap{bottom:calc(12px + env(safe-area-inset-bottom))!important}}
        @media(prefers-reduced-motion:reduce){.category-tile,.menu-card,.add-button,.floating-cart{transition:none!important}}
        /* Signature category cards: immersive food photography */
        .category-grid{grid-template-columns:repeat(3,minmax(0,1fr))!important;gap:22px!important}
        .category-tile{height:286px!important;min-height:286px!important;aspect-ratio:auto!important;position:relative!important;display:block!important;overflow:hidden!important;padding:0!important;border:1px solid #ffffff!important;border-radius:26px!important;background:#211a17!important;box-shadow:0 14px 34px #24150f18!important;text-align:right!important;isolation:isolate!important;transition:transform .35s cubic-bezier(.2,.8,.2,1),box-shadow .35s!important}
        .category-tile:before{content:""!important;position:absolute!important;inset:0!important;z-index:1!important;background:linear-gradient(180deg,#100b0800 24%,#100b0840 54%,#100b08e8 100%)!important;pointer-events:none!important}
        .category-tile:after{content:""!important;position:absolute!important;inset:0!important;z-index:1!important;border:1px solid #ffffff24!important;border-radius:inherit!important;pointer-events:none!important}
        .category-tile:hover{transform:translateY(-7px) scale(1.012)!important;border-color:#fff!important;box-shadow:0 24px 48px #24150f30!important}
        .category-tile-icon{position:absolute!important;inset:0!important;z-index:0!important;display:block!important;width:100%!important;height:100%!important;margin:0!important;border-radius:0!important;background:#2b211c!important;overflow:hidden!important}
        .category-tile-icon img{display:block!important;width:100%!important;height:100%!important;object-fit:cover!important;transition:transform .65s cubic-bezier(.2,.8,.2,1),filter .4s!important;filter:saturate(1.08) contrast(1.04)!important}
        .category-tile:hover .category-tile-icon img{transform:scale(1.09)!important;filter:saturate(1.2) contrast(1.06)!important}
        .category-tile-copy{position:absolute!important;z-index:2!important;right:22px!important;left:22px!important;bottom:48px!important;display:flex!important;flex-direction:column!important;gap:7px!important;min-width:0!important;align-items:flex-start!important}
        .category-tile-copy strong{display:block!important;color:#fff!important;font-size:clamp(19px,2vw,25px)!important;font-weight:950!important;line-height:1.25!important;text-shadow:0 2px 12px #0008!important;letter-spacing:-.035em!important}
        .category-tile-copy small{display:block!important;max-width:100%!important;color:#fff!important;opacity:.82!important;font-size:12px!important;line-height:1.55!important;text-shadow:0 1px 8px #0008!important}
        .category-tile-meta{position:absolute!important;z-index:2!important;right:20px!important;bottom:17px!important;display:inline-flex!important;align-items:center!important;justify-self:auto!important;margin:0!important;padding:6px 11px!important;border:1px solid #ffffff35!important;border-radius:999px!important;background:#ffffff1c!important;color:#fff!important;font-size:11px!important;font-weight:850!important;backdrop-filter:blur(12px)!important}
        .category-tile-arrow{position:absolute!important;z-index:2!important;top:17px!important;left:17px!important;display:grid!important;place-items:center!important;width:40px!important;height:40px!important;padding:10px!important;border:1px solid #ffffff45!important;border-radius:50%!important;background:#17110e55!important;color:#fff!important;backdrop-filter:blur(12px)!important;transition:transform .25s,background .25s!important}
        .category-tile:hover .category-tile-arrow{transform:translateX(-4px)!important;background:#e43d24!important}
        @media(max-width:1050px){.category-grid{grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:16px!important}.category-tile{height:260px!important;min-height:260px!important}}
        @media(max-width:700px){.category-grid{grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:12px!important}.category-tile{height:218px!important;min-height:218px!important;border-radius:19px!important}.category-tile-copy{right:13px!important;left:13px!important;bottom:42px!important;gap:5px!important}.category-tile-copy strong{font-size:17px!important}.category-tile-copy small{font-size:10px!important;line-height:1.45!important}.category-tile-meta{right:12px!important;bottom:11px!important;padding:4px 8px!important;font-size:9px!important}.category-tile-arrow{top:10px!important;left:10px!important;width:32px!important;height:32px!important;padding:7px!important}}
        @media(max-width:390px){.category-grid{gap:9px!important}.category-tile{height:190px!important;min-height:190px!important}.category-tile-copy strong{font-size:15px!important}.category-tile-copy small{font-size:9px!important}}


        /* Foodkib-inspired storefront: clean catalog, category chips and compact product tiles */
        .app-shell{background:#eef3f8!important;color:#20242a!important}
        .app-shell .topbar{margin:22px auto 12px!important;width:min(1180px,calc(100% - 40px))!important;border:1px solid #e9edf2!important;border-radius:22px!important;background:rgba(255,255,255,.94)!important;box-shadow:0 8px 30px #25364b0a!important}
        .app-shell .topbar-inner{min-height:66px!important}
        .app-shell .menu-section{width:min(1180px,calc(100% - 40px))!important;margin:0 auto 28px!important;padding:22px!important;border:1px solid #e8edf2!important;border-radius:24px!important;background:#fff!important;box-shadow:0 10px 35px #25364b0a!important}
        .app-shell .menu-heading{margin-bottom:18px!important}
        .app-shell .menu-title{font-size:clamp(25px,3vw,34px)!important;color:#20242a!important}
        .app-shell .section-kicker{color:#e46d2f!important}
        .app-shell .menu-heading-meta span{background:#f2f5f8!important;color:#59616c!important;border-radius:99px!important;padding:8px 13px!important}
        .app-shell .menu-search{margin:0 0 18px!important;border:1px solid #e8edf2!important;border-radius:13px!important;background:#f8fafc!important;box-shadow:none!important}
        .reference-menu-layout{display:grid;gap:18px}
        .reference-category-strip{display:flex;gap:8px;overflow-x:auto;padding:2px 1px 10px;scrollbar-width:thin;scrollbar-color:#d4dce5 transparent;white-space:nowrap}
        .reference-category-pill{flex:0 0 auto;min-height:36px;padding:8px 15px;border:1px solid #e7ebef;border-radius:999px;background:#fff;color:#555e68;font-size:12px;font-weight:800;transition:background .18s,border-color .18s,color .18s,transform .18s}
        .reference-category-pill:hover{transform:translateY(-1px);border-color:#f2b18f;color:#d95e2a}
        .reference-category-pill.is-active{border-color:#e96e35;background:#e96e35;color:#fff;box-shadow:0 5px 14px #e96e3530}
        .reference-products-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:16px}
        .reference-products-grid .menu-card{min-width:0;overflow:hidden;border:1px solid #e9edf1!important;border-radius:15px!important;background:#f1f5f9!important;box-shadow:0 4px 14px #26384a08!important;transition:transform .2s,box-shadow .2s!important}
        .reference-products-grid .menu-card:hover{transform:translateY(-3px)!important;box-shadow:0 12px 24px #26384a14!important}
        .reference-products-grid .menu-card-top{padding:9px 9px 0!important}
        .reference-products-grid .menu-card-top .menu-art{height:150px!important;min-height:150px!important;border-radius:10px!important;overflow:hidden!important}
        .reference-products-grid .menu-card-top .menu-art img{width:100%!important;height:100%!important;object-fit:cover!important}
        .reference-products-grid .menu-card-copy{padding:11px 12px 4px!important}
        .reference-products-grid .menu-card-copy h4{margin:0 0 4px!important;color:#252a30!important;font-size:14px!important;font-weight:900!important;line-height:1.5!important}
        .reference-products-grid .menu-card-copy p{min-height:34px!important;margin:0!important;color:#7b838c!important;font-size:11px!important;line-height:1.55!important}
        .reference-products-grid .menu-card-bottom{display:flex!important;flex-direction:row!important;align-items:center!important;justify-content:space-between!important;gap:8px!important;padding:8px 12px 12px!important}
        .reference-products-grid .menu-price{color:#20242a!important;font-size:17px!important;font-weight:950!important;white-space:nowrap}
        .reference-products-grid .menu-price small{font-size:10px!important;color:#7b838c!important}
        .reference-products-grid .add-button{width:auto!important;min-height:34px!important;padding:7px 11px!important;border:0!important;border-radius:8px!important;background:#f07835!important;color:#fff!important;font-size:11px!important;font-weight:900!important;white-space:nowrap;box-shadow:0 4px 10px #f0783525!important}
        .reference-products-grid .add-button:hover{background:#df6028!important;transform:translateY(-1px)}
        .reference-products-grid .menu-card-badge{top:16px!important;right:16px!important;border-radius:99px!important;background:#20242a!important;color:#fff!important}
        .app-shell .floating-cart-wrap{width:min(470px,calc(100% - 28px))!important}
        .app-shell .floating-cart{border-radius:15px!important;background:#202832!important;box-shadow:0 12px 34px #1c2b3a35!important}
        .app-shell .floating-cart-icon{background:#ed7135!important}
        @media(max-width:1000px){.reference-products-grid{grid-template-columns:repeat(3,minmax(0,1fr))!important}.reference-products-grid .menu-card-top .menu-art{height:145px!important;min-height:145px!important}}
        @media(max-width:720px){.app-shell .topbar{width:calc(100% - 20px)!important;margin:10px auto!important}.app-shell .menu-section{width:calc(100% - 20px)!important;padding:14px!important;border-radius:17px!important}.reference-products-grid{grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:10px!important}.reference-products-grid .menu-card-top{padding:7px 7px 0!important}.reference-products-grid .menu-card-top .menu-art{height:118px!important;min-height:118px!important}.reference-products-grid .menu-card-copy{padding:8px 9px 3px!important}.reference-products-grid .menu-card-copy h4{font-size:12px!important}.reference-products-grid .menu-card-copy p{font-size:10px!important;min-height:32px!important}.reference-products-grid .menu-card-bottom{padding:7px 9px 10px!important;gap:5px!important}.reference-products-grid .menu-price{font-size:14px!important}.reference-products-grid .add-button{min-height:31px!important;padding:6px 8px!important;font-size:10px!important}.reference-category-strip{gap:6px}.reference-category-pill{min-height:33px;padding:7px 12px;font-size:11px}}
        @media(max-width:360px){.reference-products-grid{gap:8px!important}.reference-products-grid .menu-card-top .menu-art{height:104px!important;min-height:104px!important}.reference-products-grid .menu-card-bottom{align-items:stretch!important;flex-direction:column!important}.reference-products-grid .add-button{width:100%!important;justify-content:center!important}}

        /* Final storefront polish — keep the olive and warm-gold brand palette. */
        .app-shell{--aboud-olive:#244638;--aboud-olive-deep:#18382d;--aboud-gold:#c9953d;--aboud-gold-dark:#b7832e;padding-bottom:112px!important;background:#f7f6f0!important}
        .app-shell .menu-section{max-width:1480px!important;width:calc(100% - 48px)!important;margin-inline:auto!important}
        .app-shell .reference-products-grid .menu-card{display:flex!important;flex-direction:column!important;min-height:0!important;background:#fff!important;border:1px solid #e7e5dc!important;border-radius:20px!important;box-shadow:0 7px 22px #18382d0a!important}
        .app-shell .reference-products-grid .menu-card:hover{transform:translateY(-4px)!important;border-color:#d8c49c!important;box-shadow:0 15px 30px #18382d14!important}
        .app-shell .reference-products-grid .menu-card-top{padding:10px 10px 0!important}
        .app-shell .reference-products-grid .menu-card-top .menu-art{height:clamp(132px,13vw,178px)!important;min-height:clamp(132px,13vw,178px)!important;border-radius:14px!important;background:#f1f0e9!important}
        .app-shell .reference-products-grid .menu-card-copy{padding:10px 13px 3px!important}
        .app-shell .reference-products-grid .menu-card-copy h4{min-height:0!important;margin:0 0 5px!important;color:#203c30!important;font-size:clamp(13px,1.05vw,16px)!important;line-height:1.55!important;display:-webkit-box!important;-webkit-line-clamp:2!important;-webkit-box-orient:vertical!important;overflow:hidden!important}
        .app-shell .reference-products-grid .menu-card-copy p{min-height:0!important;height:auto!important;margin:0!important;color:#827f73!important;font-size:11px!important;line-height:1.55!important;display:-webkit-box!important;-webkit-line-clamp:2!important;-webkit-box-orient:vertical!important;overflow:hidden!important}
        .app-shell .reference-products-grid .menu-card-bottom{margin-top:auto!important;padding:10px 13px 13px!important;border-top:1px solid #efeee8!important;gap:8px!important}
        .app-shell .reference-products-grid .menu-price{color:#203c30!important;font-size:clamp(15px,1.25vw,19px)!important}
        .app-shell .reference-products-grid .menu-price small{color:#8c897f!important}
        .app-shell .reference-products-grid .add-button{min-height:37px!important;padding:8px 12px!important;border-radius:11px!important;background:linear-gradient(135deg,#d2a34d,#bd8730)!important;color:#fff!important;box-shadow:0 5px 12px #bd87302b!important;font-size:12px!important}
        .app-shell .reference-products-grid .add-button:hover{background:#ad7928!important}
        .app-shell .reference-category-pill.is-active{background:#244638!important;border-color:#244638!important;box-shadow:0 5px 14px #24463825!important}
        .app-shell .reference-category-pill:hover{border-color:#c9953d!important;color:#244638!important}
        .app-shell .floating-cart-wrap{position:fixed!important;z-index:900!important;left:50%!important;right:auto!important;bottom:calc(12px + env(safe-area-inset-bottom))!important;transform:translateX(-50%)!important;width:min(360px,calc(100% - 28px))!important}
        .app-shell .floating-cart{min-height:58px!important;padding:7px 10px!important;grid-template-columns:42px minmax(0,1fr) auto!important;gap:9px!important;border:1px solid #ffffff2b!important;border-radius:17px!important;background:linear-gradient(110deg,#18382d,#285441)!important;box-shadow:0 9px 28px #18382d38!important}
        .app-shell .floating-cart-icon{width:40px!important;height:40px!important;border-radius:12px!important;background:#c9953d!important;color:#fff!important}
        .app-shell .floating-cart-copy strong{font-size:13px!important;color:#fff!important}.app-shell .floating-cart-copy span{font-size:10px!important;color:#e3e9e2!important}
        .app-shell .floating-cart-total{font-size:14px!important;color:#f2cb79!important}.app-shell .floating-cart-total small{font-size:9px!important}
        @media(max-width:720px){.app-shell{padding-bottom:100px!important}.app-shell .menu-section{width:calc(100% - 20px)!important;padding:12px!important}.app-shell .reference-products-grid{gap:10px!important}.app-shell .reference-products-grid .menu-card-top{padding:7px 7px 0!important}.app-shell .reference-products-grid .menu-card-top .menu-art{height:116px!important;min-height:116px!important}.app-shell .reference-products-grid .menu-card-copy{padding:8px 9px 3px!important}.app-shell .reference-products-grid .menu-card-copy h4{font-size:12px!important}.app-shell .reference-products-grid .menu-card-copy p{font-size:10px!important}.app-shell .reference-products-grid .menu-card-bottom{padding:7px 9px 9px!important}.app-shell .reference-products-grid .add-button{min-height:32px!important;font-size:10px!important}.app-shell .floating-cart-wrap{width:min(340px,calc(100% - 24px))!important;bottom:calc(9px + env(safe-area-inset-bottom))!important}}
        @media(prefers-reduced-motion:reduce){.app-shell .menu-card,.app-shell .floating-cart{transition:none!important}}
        /* Order tracking experience — olive, gold and warm ivory */
        .app-shell .order-tracking-overlay{position:fixed;inset:0;z-index:1500;overflow-y:auto;background:rgba(20,35,28,.62);backdrop-filter:blur(9px);padding:24px 16px;display:flex;justify-content:center;align-items:flex-start}
        .app-shell .order-tracking-page{width:min(980px,100%);margin:auto;background:#fffefa;border:1px solid #e8e6dc;border-radius:26px;box-shadow:0 28px 90px #10271d45;padding:24px 28px 22px;color:#243c30}
        .app-shell .tracking-page-top{display:flex;align-items:center;justify-content:space-between;padding-bottom:16px;border-bottom:1px solid #eeeee7}
        .app-shell .tracking-brand{display:flex;align-items:center;gap:10px;font-weight:950;font-size:16px}.app-shell .tracking-brand .brand-mark{width:38px;height:38px}
        .app-shell .tracking-close{width:38px;height:38px;border:1px solid #e8e8df;border-radius:50%;background:#fff;color:#657267;display:grid;place-items:center;cursor:pointer}
        .app-shell .tracking-heading{text-align:center;padding:24px 10px 10px}.app-shell .tracking-eyebrow{display:inline-flex;padding:6px 12px;border-radius:30px;background:#f4f0e4;color:#98702d;font-size:12px;font-weight:900}
        .app-shell .tracking-heading h2{margin:12px 0 5px;color:#203d30;font-size:clamp(23px,3vw,34px);font-weight:950;letter-spacing:-.04em}.app-shell .tracking-heading p{margin:0;color:#7d887e;font-size:14px}
        .app-shell .tracking-stages{display:grid;grid-template-columns:1fr 1.05fr 1fr 1.05fr 1fr;align-items:center;gap:8px;padding:18px 3% 22px}
        .app-shell .tracking-stage{display:flex;flex-direction:column;align-items:center;text-align:center;gap:6px;min-width:0}.app-shell .tracking-illustration{position:relative;width:104px;height:104px;border-radius:28px 28px 28px 8px;display:grid;place-items:center;background:#eff5ed;border:1px solid #e0ebdf;box-shadow:inset 0 0 0 7px #f8fbf6}
        .app-shell .tracking-illustration span{font-size:48px;filter:drop-shadow(0 7px 5px #233d301c)}.app-shell .tracking-illustration i{position:absolute;right:9px;bottom:8px;width:25px;height:25px;border-radius:50%;display:grid;place-items:center;background:#2c7652;color:white;font-style:normal;font-weight:900;border:3px solid white}
        .app-shell .tracking-illustration--preparing{background:#fff5df;border-color:#f1e5c9;box-shadow:inset 0 0 0 7px #fffbf1}.app-shell .tracking-illustration--delivery{background:#edf4f7;border-color:#e0e9ec;box-shadow:inset 0 0 0 7px #f8fbfc}
        .app-shell .tracking-stage strong{font-size:14px;font-weight:950;color:#2b4034}.app-shell .tracking-stage small{font-size:11px;color:#8b938b;line-height:1.5}
        .app-shell .tracking-stage-connector{height:4px;background:#e8e9e1;border-radius:9px;position:relative;margin-top:-45px;overflow:hidden}.app-shell .tracking-stage-connector span{display:block;width:0;height:100%;background:#4d9367;border-radius:9px}.app-shell .tracking-stage-connector:first-of-type span{width:100%}
        .app-shell .tracking-stage.is-current .tracking-illustration{border:2px solid #6da27c;box-shadow:0 8px 22px #3b79521b,inset 0 0 0 7px #f5faf3}.app-shell .tracking-stage.is-current strong{color:#2e8052}
        .app-shell .tracking-status-banner{display:flex;align-items:center;gap:12px;padding:14px 16px;border:1px solid #dce9dd;background:#f3f8f1;border-radius:16px;margin:2px 0 16px}.app-shell .tracking-status-icon{width:38px;height:38px;flex:0 0 38px;border-radius:12px;background:#2d7650;color:#fff;display:grid;place-items:center}.app-shell .tracking-status-banner>div:nth-child(2){display:grid;gap:3px;min-width:0;flex:1}.app-shell .tracking-status-banner strong{font-size:14px;color:#28583d}.app-shell .tracking-status-banner span{font-size:11px;color:#7a897d}.app-shell .tracking-status-banner>b{font-size:13px;color:#8c6a2c;white-space:nowrap}
        .app-shell .tracking-info-grid{display:grid;grid-template-columns:1.05fr .95fr;gap:14px}.app-shell .tracking-info-card{border:1px solid #e9e9e1;border-radius:17px;background:#fff;padding:16px;min-width:0}.app-shell .tracking-card-heading{display:flex;align-items:center;justify-content:space-between;gap:8px;padding-bottom:12px;border-bottom:1px solid #eff0e9;margin-bottom:7px}.app-shell .tracking-card-heading>div{display:flex;align-items:center;gap:8px;color:#b58a3b}.app-shell .tracking-card-heading h3{margin:0;color:#304537;font-size:14px;font-weight:950}.app-shell .tracking-card-heading>span{font-size:10px;color:#8d9289}
        .app-shell .tracking-detail-row{display:flex;align-items:center;gap:10px;padding:8px 0}.app-shell .tracking-detail-icon{width:30px;height:30px;flex:0 0 30px;border-radius:10px;background:#f6f3e9;display:grid;place-items:center;font-size:14px}.app-shell .tracking-detail-row>div{display:grid;gap:2px;min-width:0}.app-shell .tracking-detail-row small{font-size:10px;color:#92988f}.app-shell .tracking-detail-row strong{font-size:12px;color:#34483a;overflow-wrap:anywhere}
        .app-shell .tracking-map-link{display:flex;align-items:center;gap:7px;margin-top:8px;padding:10px 11px;border-radius:10px;background:#f3f7f1;color:#36734d;text-decoration:none;font-size:11px;font-weight:900}.app-shell .tracking-map-link svg:last-child{margin-right:auto}
        .app-shell .tracking-summary-toggle{width:100%;border:0;background:transparent;display:flex;align-items:center;justify-content:space-between;gap:10px;padding:2px 0 13px;cursor:pointer;text-align:right}.app-shell .tracking-summary-toggle>span:first-child{display:flex;align-items:center;gap:8px;color:#b58a3b}.app-shell .tracking-summary-toggle strong{font-size:14px;color:#304537}.app-shell .tracking-summary-toggle small{font-size:10px;color:#92988f}.app-shell .tracking-summary-total{display:flex;align-items:center;gap:5px;color:#2d4636;font-size:16px;font-weight:950;white-space:nowrap}.app-shell .tracking-summary-total small{font-size:10px}.app-shell .tracking-summary-total b{font-size:20px;color:#a7a99f;transition:transform .2s}.app-shell .tracking-summary-total b.is-expanded{transform:rotate(180deg)}
        .app-shell .tracking-summary-content{border-top:1px solid #eff0e9;padding-top:8px}.app-shell .tracking-order-line{display:flex;justify-content:space-between;gap:10px;padding:8px 0;border-bottom:1px dashed #eceee7;font-size:11px;color:#6e7a70}.app-shell .tracking-order-line strong{color:#354b3c;white-space:nowrap}.app-shell .tracking-order-line b{color:#9b793c}.app-shell .tracking-order-grand{font-weight:950;border:0;color:#2b4936}.app-shell .tracking-order-grand strong{font-size:14px;color:#2b7650}.app-shell .tracking-customer-notes{margin:8px 0 0;padding:9px;background:#faf7ee;border-radius:9px;color:#7d715a;font-size:11px}
        .app-shell .tracking-payment-note{display:flex;align-items:center;gap:7px;padding-top:12px;margin-top:10px;border-top:1px solid #eff0e9;color:#738176;font-size:11px}.app-shell .tracking-payment-note svg{color:#4c8a5e}
        .app-shell .tracking-footer-actions{display:flex;align-items:center;justify-content:space-between;gap:14px;padding-top:16px}.app-shell .tracking-footer-actions p{margin:0;color:#8a9188;font-size:11px}.app-shell .tracking-footer-actions a{color:#2e7650;font-weight:900;text-decoration:none;direction:ltr;display:inline-block}.app-shell .tracking-return-button{display:inline-flex;align-items:center;justify-content:center;gap:9px;border:0;border-radius:12px;background:linear-gradient(135deg,#2c5741,#1f4030);color:#fff;padding:12px 17px;font-size:12px;font-weight:900;cursor:pointer;box-shadow:0 7px 18px #244b3525}
        @media(max-width:700px){.app-shell .order-tracking-overlay{padding:0;align-items:stretch}.app-shell .order-tracking-page{width:100%;min-height:100dvh;border:0;border-radius:0;padding:15px 14px calc(18px + env(safe-area-inset-bottom));box-shadow:none}.app-shell .tracking-heading{padding:19px 4px 8px}.app-shell .tracking-heading h2{font-size:24px}.app-shell .tracking-heading p{font-size:12px}.app-shell .tracking-stages{grid-template-columns:1fr;gap:8px;padding:13px 2px 17px}.app-shell .tracking-stage{display:grid;grid-template-columns:58px minmax(0,1fr);grid-template-rows:auto auto;column-gap:11px;text-align:right;justify-items:start;align-items:center}.app-shell .tracking-illustration{grid-row:1/3;width:56px;height:56px;border-radius:17px;box-shadow:inset 0 0 0 4px #f8fbf6}.app-shell .tracking-illustration span{font-size:27px}.app-shell .tracking-illustration i{width:19px;height:19px;right:-4px;bottom:-3px;font-size:10px;border-width:2px}.app-shell .tracking-stage strong{align-self:end;font-size:12px}.app-shell .tracking-stage small{align-self:start;font-size:10px}.app-shell .tracking-stage-connector{display:none}.app-shell .tracking-info-grid{grid-template-columns:1fr;gap:10px}.app-shell .tracking-info-card{padding:13px;border-radius:14px}.app-shell .tracking-status-banner{padding:11px;gap:9px}.app-shell .tracking-status-banner strong{font-size:12px}.app-shell .tracking-status-banner span{font-size:10px}.app-shell .tracking-footer-actions{align-items:stretch;flex-direction:column-reverse}.app-shell .tracking-return-button{width:100%;min-height:46px}.app-shell .tracking-footer-actions p{text-align:center}}
        /* Compact order confirmation inspired by the supplied mobile tracking reference */
        .app-shell .order-tracking-overlay{background:#f7f7f3;backdrop-filter:none;padding:0;align-items:stretch;justify-content:center}
        .app-shell .order-tracking-page.tracking-reference-layout{position:relative;width:min(100%,440px);min-height:100dvh;margin:0 auto;border:0;border-radius:0;background:#fff;padding:0 17px 18px;box-shadow:0 0 0 1px #ecece7;overflow-y:auto}
        .app-shell .tracking-reference-layout .tracking-close{position:absolute;top:12px;left:12px;z-index:2;width:30px;height:30px;border:0;background:transparent}
        .app-shell .tracking-hero-art{height:235px;margin:0 -17px 0;display:flex;align-items:flex-end;justify-content:center;overflow:hidden;background:#fff9e9}
        .app-shell .tracking-hero-arch{position:relative;width:290px;height:205px;border-radius:155px 155px 0 0;background:#d8f4dc;display:flex;align-items:center;justify-content:center}
        .app-shell .tracking-hero-arch:before{content:"";position:absolute;width:220px;height:174px;bottom:0;border-radius:120px 120px 0 0;background:#fff}
        .app-shell .tracking-hero-person{position:relative;z-index:1;font-size:116px;line-height:1;filter:drop-shadow(0 8px 5px #263d241c);transform:translateY(8px)}
        .app-shell .tracking-hero-phone{position:absolute;z-index:2;right:91px;bottom:54px;width:35px;height:43px;border-radius:7px;background:#16a34a;color:#fff;display:grid;place-items:center;font-size:24px;font-weight:900;border:3px solid white}
        .app-shell .tracking-heading--reference{text-align:right;padding:12px 0 8px}
        .app-shell .tracking-heading--reference h2{font-size:21px;margin:0 0 3px;color:#202820;letter-spacing:0}
        .app-shell .tracking-heading--reference p{font-size:11px;color:#858b83;margin:0}
        .app-shell .tracking-order-number{font-size:11px;color:#7a8179;margin-top:8px}.app-shell .tracking-order-number strong{color:#273d2e;direction:ltr;display:inline-block}
        .app-shell .tracking-progress-line{display:flex;align-items:center;justify-content:space-between;gap:4px;padding:9px 0 13px;direction:ltr}
        .app-shell .tracking-progress-step{display:flex;flex-direction:column;align-items:center;gap:4px;min-width:48px;color:#a9ada7}
        .app-shell .tracking-progress-step>span{width:23px;height:23px;border-radius:5px;background:#e6e8e4;display:grid;place-items:center;color:#fff}
        .app-shell .tracking-progress-step small{font-size:8px;color:#8b918a;white-space:nowrap;direction:rtl}
        .app-shell .tracking-progress-step.is-active>span{background:#19a34a}.app-shell .tracking-progress-step.is-active small{color:#26954b;font-weight:900}
        .app-shell .tracking-progress-line>i{height:2px;flex:1;background:#d9ddd8;margin-top:-13px}.app-shell .tracking-progress-line>i.is-active{background:#22a34a}
.app-shell .tracking-progress-step.is-current>span{box-shadow:0 0 0 4px #19a34a20,0 0 0 1px #19a34a}.app-shell .tracking-live-status{display:flex;align-items:center;gap:10px;padding:10px 12px;margin:0 0 12px;border:1px solid #dcebdd;border-radius:11px;background:#f4faf3;color:#28583d}.app-shell .tracking-live-dot{width:9px;height:9px;flex:0 0 9px;border-radius:50%;background:#20a34a;box-shadow:0 0 0 4px #20a34a20}.app-shell .tracking-live-status>div{display:grid;gap:2px;flex:1;min-width:0}.app-shell .tracking-live-status strong{font-size:11px}.app-shell .tracking-live-status small{font-size:9px;color:#758478}.app-shell .tracking-live-pulse{font-size:9px;font-weight:900;color:#218b48;background:#e2f4e5;padding:4px 7px;border-radius:20px}.app-shell .tracking-live-status.is-cancelled{background:#fff5f3;border-color:#f0d7d2;color:#a13e31}.app-shell .tracking-live-status.is-cancelled .tracking-live-dot{background:#d94a3a;box-shadow:0 0 0 4px #d94a3a20}
        .app-shell .tracking-reference-card{border:1px solid #dedfdd;border-radius:12px;background:#fff;padding:12px 12px 10px;margin:0 0 10px;box-shadow:0 1px 3px #00000008}
        .app-shell .tracking-reference-card .tracking-card-heading{padding-bottom:8px;margin-bottom:5px;border:0}
        .app-shell .tracking-reference-card .tracking-card-heading h3{font-size:11px;color:#444b45}.app-shell .tracking-reference-card .tracking-card-heading>span{font-size:9px;color:#555;direction:ltr}
        .app-shell .tracking-route-row{display:flex;align-items:flex-start;gap:9px;padding:5px 0}.app-shell .tracking-route-pin{width:17px;height:17px;flex:0 0 17px;border-radius:50%;background:#f3ead7;color:#c68b39;display:grid;place-items:center;font-size:9px;margin-top:2px}.app-shell .tracking-route-pin--from{background:#f7e8ec;color:#a32345}
        .app-shell .tracking-route-row>div{display:grid;gap:2px;min-width:0}.app-shell .tracking-route-row small{font-size:9px;color:#8a8e89}.app-shell .tracking-route-row strong{font-size:10px;color:#363d37}.app-shell .tracking-route-row p{margin:0;font-size:9px;color:#737a73;overflow-wrap:anywhere}.app-shell .tracking-route-row b{font-size:9px;color:#777;justify-self:start}
        .app-shell .tracking-reference-card .tracking-map-link{margin-top:4px;padding:7px 8px;font-size:9px;border-radius:7px}
        .app-shell .tracking-summary-preview{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:1px 0 9px}.app-shell .tracking-summary-preview>div{display:grid;gap:3px}.app-shell .tracking-summary-preview strong{font-size:10px;color:#424942}.app-shell .tracking-summary-preview small{font-size:9px;color:#858b84}.app-shell .tracking-summary-preview>strong{font-size:10px;white-space:nowrap;direction:ltr}
        .app-shell .tracking-summary-toggle--reference{border-top:1px solid #e7e8e5;width:100%;padding:8px 0 0;justify-content:center;gap:6px;color:#329354;font-size:10px;font-weight:900}.app-shell .tracking-summary-toggle--reference b{font-size:17px;color:#6c766d;transition:transform .2s}.app-shell .tracking-summary-toggle--reference b.is-expanded{transform:rotate(180deg)}
        .app-shell .tracking-reference-footer{display:flex;align-items:center;justify-content:space-between;padding:6px 2px 0;color:#81877f;font-size:9px}.app-shell .tracking-reference-footer span{display:flex;align-items:center;gap:5px}.app-shell .tracking-reference-footer span svg{color:#26984a}.app-shell .tracking-reference-footer button{border:0;background:transparent;color:#2d8d4b;font-size:10px;font-weight:900;cursor:pointer}
        @media(max-width:480px){.app-shell .order-tracking-page.tracking-reference-layout{width:100%;padding-left:14px;padding-right:14px}.app-shell .tracking-hero-art{margin-left:-14px;margin-right:-14px;height:220px}.app-shell .tracking-hero-arch{width:270px;height:192px}.app-shell .tracking-hero-person{font-size:106px}}

        /* Checkout redesign: clean ivory canvas, deep forest summary, clear next steps */
        .app-shell .cart-overlay{position:fixed!important;inset:0!important;z-index:1400!important;display:flex!important;align-items:center!important;justify-content:center!important;padding:22px!important}
        .app-shell .cart-overlay-backdrop{position:absolute!important;inset:0!important;background:rgba(18,25,22,.72)!important;backdrop-filter:blur(10px)!important}
        .app-shell .cart-drawer{position:relative!important;z-index:1!important;width:min(1240px,calc(100vw - 44px))!important;max-height:min(92vh,940px)!important;height:auto!important;margin:0!important;overflow:auto!important;border:1px solid #e8e8df!important;border-radius:28px!important;background:#f7f8f5!important;box-shadow:0 34px 110px #07140e66!important;color:#202b25!important}
        .app-shell .cart-drawer-header{position:sticky!important;top:0!important;z-index:8!important;min-height:76px!important;padding:16px 28px!important;background:rgba(255,255,255,.94)!important;border-bottom:1px solid #e9ece6!important;backdrop-filter:blur(18px)!important}
        .app-shell .cart-drawer-header>span{font-size:14px!important;font-weight:850!important;color:#738078!important}
        .app-shell .drawer-close-button{display:inline-flex!important;align-items:center!important;gap:7px!important;border:1px solid #e5e9e3!important;border-radius:999px!important;padding:9px 15px!important;background:#fff!important;color:#315642!important;font-weight:850!important;cursor:pointer!important}
        .app-shell .cart-overlay-grid{direction:rtl!important;grid-template-columns:minmax(0,1.55fr) minmax(310px,.78fr)!important;gap:22px!important;padding:26px!important;align-items:stretch!important}
        .app-shell .cart-panel{min-width:0!important;padding:28px!important;border:1px solid #e7ebe5!important;border-radius:24px!important;background:#fff!important;box-shadow:0 10px 35px #183b2609!important}
        .app-shell .panel-heading{display:flex!important;align-items:center!important;justify-content:space-between!important;gap:14px!important;padding-bottom:22px!important;margin-bottom:12px!important;border-bottom:1px solid #edf0eb!important}
        .app-shell .panel-heading-title{display:flex!important;align-items:center!important;gap:14px!important;flex-wrap:wrap!important}
        .app-shell .panel-title{margin:0!important;font-size:clamp(22px,2.4vw,30px)!important;font-weight:950!important;letter-spacing:-.04em!important;color:#202b25!important}
        .app-shell .items-count{padding:7px 13px!important;border-radius:999px!important;background:#fff1e9!important;color:#c64b2d!important;font-size:12px!important;font-weight:950!important}
        .app-shell .clear-button{display:inline-flex!important;align-items:center!important;gap:7px!important;border:0!important;background:transparent!important;color:#8d8178!important;font-size:12px!important;font-weight:850!important;cursor:pointer!important}
        .app-shell .inline-notice{margin:16px 0!important;padding:13px 15px!important;border:1px solid #f2e6c8!important;border-radius:13px!important;background:#fff8e9!important;color:#8d6731!important}
        .app-shell .cart-item{position:relative!important;grid-template-columns:100px minmax(0,1fr) auto!important;gap:18px!important;padding:20px 0!important;border-bottom:1px solid #edf0eb!important;animation:cartItemIn .35s both}
        .app-shell .cart-item>.menu-art{width:100px!important;height:100px!important;border-radius:18px!important;background:#f4f5f1!important;box-shadow:0 5px 15px #1a30200d!important}
        .app-shell .item-copy{align-self:center!important;min-width:0!important}
        .app-shell .item-name{margin:0 0 7px!important;font-size:17px!important;font-weight:950!important;line-height:1.5!important;color:#202b25!important}
        .app-shell .item-description{margin:0 0 8px!important;color:#8a938b!important;font-size:12px!important;line-height:1.7!important}
        .app-shell .unit-price{color:#9a7660!important;font-size:11px!important;font-weight:750!important}
        .app-shell .item-end{display:flex!important;flex-direction:column!important;align-items:flex-end!important;justify-content:center!important;gap:10px!important;min-width:112px!important}
        .app-shell .line-price{font-size:16px!important;font-weight:950!important;color:#c64b2d!important;white-space:nowrap!important}
        .app-shell .quantity-control{display:inline-flex!important;align-items:center!important;gap:12px!important;padding:5px!important;border:1px solid #e8ece6!important;border-radius:999px!important;background:#fbfcfa!important}
        .app-shell .quantity-button{width:32px!important;height:32px!important;border:0!important;border-radius:50%!important;background:#fff!important;color:#c64b2d!important;box-shadow:0 2px 7px #1d30200c!important}
        .app-shell .quantity-value{min-width:18px!important;text-align:center!important;font-size:14px!important;font-weight:950!important;color:#26352b!important}
        .app-shell .remove-button{display:inline-flex!important;align-items:center!important;gap:5px!important;border:0!important;background:transparent!important;color:#a2a8a1!important;font-size:11px!important;cursor:pointer!important}
        .app-shell .summary-card{position:sticky!important;top:98px!important;align-self:start!important;overflow:hidden!important;padding:28px!important;border:0!important;border-radius:24px!important;background:linear-gradient(155deg,#1d2923,#142019)!important;color:#fff!important;box-shadow:0 18px 42px #10271d25!important}
        .app-shell .summary-card:before{content:"";position:absolute;top:-82px;left:-72px;width:210px;height:210px;border-radius:50%;background:#b18a3c30;pointer-events:none}
        .app-shell .summary-top{position:relative!important;display:flex!important;align-items:center!important;gap:12px!important;padding-bottom:22px!important;border-bottom:1px solid #ffffff20!important}
        .app-shell .summary-icon{width:48px!important;height:48px!important;display:grid!important;place-items:center!important;border-radius:14px!important;background:#c94b2d!important;color:#fff!important}
        .app-shell .summary-title{margin:0!important;color:#fff!important;font-size:21px!important;font-weight:950!important}
        .app-shell .summary-rows{position:relative!important;display:grid!important;gap:0!important;padding:13px 0 17px!important}
        .app-shell .summary-row{display:flex!important;justify-content:space-between!important;align-items:center!important;gap:12px!important;padding:13px 0!important;color:#c3cbc4!important;font-size:13px!important}
        .app-shell .summary-row>span:last-child{color:#fff!important;font-weight:900!important;white-space:nowrap!important}
        .app-shell .summary-total{position:relative!important;display:flex!important;align-items:center!important;justify-content:space-between!important;gap:10px!important;margin:3px 0 0!important;padding:20px!important;border-radius:18px!important;background:#fff4e8!important;color:#24372b!important}
        .app-shell .total-label{display:grid!important;gap:5px!important;font-size:14px!important;font-weight:950!important}.app-shell .total-label small{font-size:10px!important;color:#a69a8a!important;font-weight:700!important}
        .app-shell .total-price{font-size:clamp(23px,2.4vw,32px)!important;font-weight:1000!important;color:#d85a38!important;white-space:nowrap!important}
        .app-shell .checkout-button{position:relative!important;display:flex!important;align-items:center!important;justify-content:center!important;gap:10px!important;min-height:60px!important;margin-top:13px!important;border:0!important;border-radius:15px!important;background:linear-gradient(135deg,#e34d2e,#c83c25)!important;color:#fff!important;font-size:16px!important;font-weight:950!important;box-shadow:0 12px 25px #e34d2e38!important;transition:transform .2s,filter .2s!important}
        .app-shell .checkout-button:hover:not(:disabled){transform:translateY(-2px)!important;filter:brightness(1.05)!important}
        .app-shell .checkout-button:disabled{opacity:.45!important;cursor:not-allowed!important}
        .app-shell .security-note,.app-shell .summary-footnote{position:relative!important;color:#c1cbc2!important;font-size:11px!important}
        .app-shell .security-note{display:flex!important;align-items:center!important;justify-content:center!important;gap:7px!important;margin:15px 0!important}.app-shell .security-note svg{color:#8dbb94!important}
        .app-shell .summary-footnote{display:flex!important;align-items:center!important;justify-content:center!important;gap:7px!important;padding-top:13px!important;border-top:1px solid #ffffff1c!important}
        .app-shell .empty-state{min-height:300px!important;display:grid!important;place-items:center!important;text-align:center!important}.app-shell .empty-plate{width:76px!important;height:76px!important;margin:0 auto 16px!important;border-radius:24px!important;background:#eff5ef!important;color:#477456!important;display:grid!important;place-items:center!important}.app-shell .empty-title{font-size:21px!important;color:#26382c!important;font-weight:950!important}.app-shell .empty-text{max-width:300px!important;color:#879187!important;font-size:13px!important;line-height:1.8!important}.app-shell .empty-cta{border:0!important;border-radius:12px!important;background:#28563f!important;color:#fff!important;padding:12px 20px!important;font-weight:900!important}
        /* The two checkout screens share a consistent checkout workspace */
        .app-shell .cart-divider{display:flex!important;align-items:center!important;gap:15px!important;margin:35px 0 18px!important;color:#9a7944!important;font-size:12px!important;font-weight:950!important}
        .app-shell .cart-divider:before{content:"";width:8px;height:8px;border-radius:50%;background:#c99a4b;box-shadow:0 0 0 5px #c99a4b20}.app-shell .cart-divider>div{height:1px!important;flex:1!important;background:linear-gradient(90deg,#e7e9e2,transparent)!important}
        .app-shell .checkout-only-grid{width:min(100%,1050px)!important;margin:0 auto 60px!important;display:block!important}
        .app-shell .checkout-card{position:relative!important;overflow:hidden!important;padding:clamp(22px,4vw,42px)!important;border:1px solid #e6ebe4!important;border-radius:26px!important;background:#fff!important;box-shadow:0 18px 55px #1a38240d!important;color:#26352b!important}
        .app-shell .checkout-card:before{content:"";position:absolute;top:0;right:0;left:0;height:5px;background:linear-gradient(90deg,#d7b66f,#2f6248,#d7b66f)}
        .app-shell .checkout-card-top{display:flex!important;align-items:center!important;justify-content:space-between!important;gap:12px!important;margin-bottom:23px!important}
        .app-shell .step-label{display:inline-flex!important;align-items:center!important;padding:8px 14px!important;border-radius:999px!important;background:#edf5ee!important;color:#2f6847!important;font-size:12px!important;font-weight:950!important}
        .app-shell .back-step-button{display:inline-flex!important;align-items:center!important;gap:6px!important;border:1px solid #e7ebe5!important;border-radius:999px!important;background:#fff!important;color:#647469!important;padding:9px 14px!important;font-size:12px!important;font-weight:850!important}
        .app-shell .checkout-card h2{margin:0 0 8px!important;color:#20372a!important;font-size:clamp(23px,3vw,32px)!important;font-weight:1000!important;letter-spacing:-.04em!important}
        .app-shell .checkout-intro{margin:0 0 25px!important;color:#89948a!important;font-size:13px!important;line-height:1.8!important}
        .app-shell .customer-form{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:17px!important;margin:22px 0!important}
        .app-shell .form-field{display:grid!important;gap:8px!important}.app-shell .form-field--full{grid-column:1/-1!important}
        .app-shell .form-field label{color:#34483a!important;font-size:12px!important;font-weight:900!important}.app-shell .form-field label span{color:#9ba39a!important;font-weight:600!important}
        .app-shell .form-field input,.app-shell .form-field textarea{width:100%!important;min-height:49px!important;padding:12px 14px!important;border:1px solid #e4eae3!important;border-radius:12px!important;background:#fafcf9!important;color:#26372c!important;font:inherit!important;font-size:13px!important;outline:none!important;transition:border-color .2s,box-shadow .2s!important}
        .app-shell .form-field textarea{min-height:86px!important;resize:vertical!important}.app-shell .form-field input:focus,.app-shell .form-field textarea:focus{border-color:#639071!important;box-shadow:0 0 0 4px #4d89551a!important}
        .app-shell .locate-button{display:flex!important;align-items:center!important;justify-content:center!important;gap:9px!important;width:100%!important;min-height:51px!important;border:1px solid #dce9dc!important;border-radius:13px!important;background:#eff7ef!important;color:#326b47!important;font-size:13px!important;font-weight:950!important}
        .app-shell .delivery-map-wrap{overflow:hidden!important;margin:17px 0!important;border:1px solid #e3e9e1!important;border-radius:17px!important;background:#f4f7f2!important}.app-shell .delivery-map{height:300px!important}
        .app-shell .location-success,.app-shell .location-error{display:flex!important;align-items:center!important;gap:11px!important;margin:14px 0!important;padding:14px 16px!important;border-radius:13px!important;font-size:12px!important}.app-shell .location-success{border:1px solid #d9ead9!important;background:#f0f8ef!important;color:#326d45!important}.app-shell .location-error{border:1px solid #f0d8d1!important;background:#fff4f0!important;color:#b44730!important}
        .app-shell .confirm-location-button,.app-shell .telegram-button{display:flex!important;align-items:center!important;justify-content:center!important;gap:10px!important;width:100%!important;min-height:57px!important;margin-top:20px!important;border:0!important;border-radius:14px!important;background:linear-gradient(135deg,#315f45,#214632)!important;color:#fff!important;font-size:15px!important;font-weight:950!important;box-shadow:0 10px 24px #28543a26!important}
        .app-shell .confirm-location-button:disabled{opacity:.4!important;box-shadow:none!important;cursor:not-allowed!important}
        .app-shell .review-block{margin:17px 0!important;padding:19px!important;border:1px solid #e8ede6!important;border-radius:16px!important;background:#fbfcfa!important}
        .app-shell .review-block h3{margin:0 0 13px!important;color:#31563e!important;font-size:14px!important;font-weight:950!important}
        .app-shell .review-details{display:grid!important;grid-template-columns:140px minmax(0,1fr)!important;gap:12px!important;font-size:12px!important}.app-shell .review-details span{color:#929b91!important}.app-shell .review-details strong{color:#34483a!important;overflow-wrap:anywhere!important}
        .app-shell .review-product{display:flex!important;justify-content:space-between!important;gap:12px!important;padding:10px 0!important;border-bottom:1px dashed #e5eae3!important;color:#647267!important;font-size:12px!important}.app-shell .review-product strong{color:#344b39!important;white-space:nowrap!important}
        .app-shell .review-total{display:flex!important;justify-content:space-between!important;gap:12px!important;padding:13px 5px!important;color:#78847a!important;font-size:13px!important}.app-shell .review-total strong{color:#34483a!important;font-weight:950!important;white-space:nowrap!important}.app-shell .review-total--grand{margin-top:8px!important;padding:18px!important;border-radius:15px!important;background:#edf5ed!important;color:#2c5a3e!important;font-weight:950!important}.app-shell .review-total--grand strong{font-size:23px!important;color:#2f7048!important}
        .app-shell .order-number-box{margin:15px 0!important;padding:14px!important;border-radius:12px!important;background:#f0f7ef!important;color:#326a45!important;font-size:13px!important}
        .app-shell .order-send-error{padding:13px!important;border-radius:12px!important;background:#fff2ee!important;color:#b33d2b!important;font-size:12px!important}
        .app-shell .telegram-note,.app-shell .checkout-contact{text-align:center!important;color:#8a958b!important;font-size:11px!important;line-height:1.8!important}
        /* Checkout journey: spacious two-column layout with a persistent dark order summary */
        .app-shell .checkout-only-grid.checkout-workspace{width:min(100%,1180px)!important;display:grid!important;grid-template-columns:minmax(0,1.55fr) minmax(285px,.78fr)!important;align-items:start!important;gap:22px!important;margin:0 auto 64px!important;direction:rtl!important}
        .app-shell .checkout-main-column{min-width:0!important}
        .app-shell .checkout-main-column .checkout-card{min-height:100%!important;padding:clamp(22px,3vw,38px)!important;border-radius:24px!important;background:linear-gradient(180deg,#fff 0%,#fffefa 100%)!important;box-shadow:0 18px 55px #1a38240d!important}
        .app-shell .checkout-main-column .checkout-card:before{height:4px!important;background:linear-gradient(90deg,#d6b36c,#315d45,#d6b36c)!important}
        .app-shell .checkout-aside{position:sticky!important;top:95px!important;isolation:isolate!important;overflow:hidden!important;padding:27px!important;border-radius:25px!important;background:linear-gradient(150deg,#202a24 0%,#121b16 100%)!important;color:#fff!important;box-shadow:0 22px 50px #18271e2b!important}
        .app-shell .checkout-aside-glow{position:absolute!important;z-index:-1!important;top:-105px!important;left:-85px!important;width:245px!important;height:245px!important;border-radius:50%!important;background:#c49a4a30!important}
        .app-shell .checkout-aside-heading{display:flex!important;align-items:center!important;gap:13px!important;padding-bottom:22px!important;border-bottom:1px solid #ffffff20!important}
        .app-shell .checkout-aside-icon{width:48px!important;height:48px!important;display:grid!important;place-items:center!important;border-radius:15px!important;background:#d34a2d!important;color:white!important}
        .app-shell .checkout-aside-heading>div{display:grid!important;gap:4px!important}.app-shell .checkout-aside-heading strong{font-size:19px!important;font-weight:950!important}.app-shell .checkout-aside-heading small{font-size:11px!important;color:#aeb9af!important}
        .app-shell .checkout-aside-items{display:grid!important;gap:0!important;padding:12px 0!important;border-bottom:1px solid #ffffff20!important;max-height:230px!important;overflow:auto!important}
        .app-shell .checkout-aside-item,.app-shell .checkout-aside-line{display:flex!important;align-items:center!important;justify-content:space-between!important;gap:10px!important;padding:10px 0!important;font-size:12px!important;color:#c5cec6!important}
        .app-shell .checkout-aside-item>span{min-width:0!important;overflow-wrap:anywhere!important}.app-shell .checkout-aside-item b{color:#d9b66f!important;margin-right:4px!important}.app-shell .checkout-aside-item strong,.app-shell .checkout-aside-line strong{white-space:nowrap!important;color:#fff!important;font-size:12px!important;font-weight:900!important}.app-shell .checkout-aside-item small,.app-shell .checkout-aside-line small{font-size:9px!important;color:#aeb9af!important}
        .app-shell .checkout-aside-line{padding:11px 0!important}.app-shell .checkout-aside-total{display:flex!important;align-items:center!important;justify-content:space-between!important;gap:10px!important;margin-top:10px!important;padding:17px!important;border-radius:16px!important;background:#fff4e7!important;color:#25372b!important}.app-shell .checkout-aside-total>div{display:grid!important;gap:4px!important}.app-shell .checkout-aside-total span{font-size:13px!important;font-weight:950!important}.app-shell .checkout-aside-total small{font-size:10px!important;color:#a69a88!important}.app-shell .checkout-aside-total>strong{font-size:23px!important;color:#df6342!important;white-space:nowrap!important}.app-shell .checkout-aside-total>strong small{font-size:10px!important}
        .app-shell .checkout-aside-progress{display:flex!important;align-items:center!important;justify-content:space-between!important;gap:5px!important;margin:23px 0 15px!important}.app-shell .checkout-aside-progress span{display:flex!important;align-items:center!important;gap:4px!important;color:#8d9b90!important;font-size:10px!important;font-weight:850!important;white-space:nowrap!important}.app-shell .checkout-aside-progress span.is-done{color:#a9d2a9!important}.app-shell .checkout-aside-progress span.is-current{color:#f1c878!important}.app-shell .checkout-aside-progress i{height:1px!important;flex:1!important;background:#ffffff28!important}
        .app-shell .checkout-aside-secure{display:flex!important;align-items:flex-start!important;gap:8px!important;margin:0!important;padding-top:15px!important;border-top:1px solid #ffffff20!important;color:#aeb9af!important;font-size:10px!important;line-height:1.8!important}.app-shell .checkout-aside-secure svg{flex:0 0 auto!important;color:#a9d2a9!important}.app-shell .checkout-aside-brand{margin:19px 0 0!important;text-align:center!important;color:#8f9c91!important;font-size:9px!important;letter-spacing:.13em!important;font-weight:900!important}.app-shell .checkout-aside-brand span{color:#d4ad60!important;padding:0 5px!important}
        .app-shell .checkout-main-column .checkout-card h2{font-size:clamp(25px,3vw,34px)!important}.app-shell .checkout-main-column .checkout-intro{font-size:13px!important;margin-bottom:22px!important}
        .app-shell .checkout-main-column .back-step-button{transition:background .2s,border-color .2s!important}.app-shell .checkout-main-column .back-step-button:hover{background:#f5f8f3!important;border-color:#cddccc!important}
        @media(max-width:900px){.app-shell .checkout-only-grid.checkout-workspace{grid-template-columns:minmax(0,1fr) 270px!important;gap:14px!important}.app-shell .checkout-aside{padding:20px!important}}
        @media(max-width:700px){.app-shell .checkout-only-grid.checkout-workspace{grid-template-columns:minmax(0,1fr)!important;gap:13px!important;margin-bottom:38px!important}.app-shell .checkout-main-column{order:1!important}.app-shell .checkout-aside{position:relative!important;top:auto!important;order:2!important;padding:19px!important;border-radius:19px!important}.app-shell .checkout-aside-items{max-height:170px!important}.app-shell .checkout-aside-heading{padding-bottom:14px!important}.app-shell .checkout-aside-icon{width:41px!important;height:41px!important}.app-shell .checkout-aside-heading strong{font-size:16px!important}.app-shell .checkout-aside-total{padding:13px!important}.app-shell .checkout-aside-total>strong{font-size:20px!important}.app-shell .checkout-aside-progress{margin:16px 0 12px!important}.app-shell .checkout-main-column .checkout-card{padding:21px 16px!important;border-radius:19px!important}}
        @media(prefers-reduced-motion:reduce){.app-shell .checkout-main-column .back-step-button{transition:none!important}}
        @keyframes cartItemIn{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:translateY(0)}}
        @media(max-width:850px){.app-shell .cart-overlay{padding:12px!important}.app-shell .cart-drawer{width:100%!important;max-height:95dvh!important;border-radius:22px!important}.app-shell .cart-overlay-grid{grid-template-columns:1fr!important;padding:15px!important;gap:13px!important}.app-shell .summary-card{position:relative!important;top:auto!important;order:2!important}.app-shell .cart-panel{order:1!important;padding:18px!important}.app-shell .summary-card{padding:21px!important}}
        @media(max-width:560px){.app-shell .cart-overlay{padding:0!important;align-items:flex-end!important}.app-shell .cart-drawer{width:100%!important;max-height:96dvh!important;border-radius:22px 22px 0 0!important;border-bottom:0!important}.app-shell .cart-drawer-header{min-height:62px!important;padding:11px 15px!important}.app-shell .cart-drawer-header>span{font-size:11px!important}.app-shell .drawer-close-button{padding:8px 11px!important;font-size:10px!important}.app-shell .cart-overlay-grid{padding:10px!important}.app-shell .cart-panel{padding:15px!important;border-radius:17px!important}.app-shell .panel-heading{padding-bottom:14px!important}.app-shell .panel-title{font-size:21px!important}.app-shell .cart-item{grid-template-columns:70px minmax(0,1fr)!important;gap:10px!important;padding:14px 0!important}.app-shell .cart-item>.menu-art{width:70px!important;height:70px!important;border-radius:13px!important}.app-shell .item-copy{align-self:start!important}.app-shell .item-name{font-size:13px!important;margin-bottom:4px!important}.app-shell .item-description{display:none!important}.app-shell .item-end{grid-column:2!important;display:grid!important;grid-template-columns:1fr auto!important;grid-template-rows:auto auto!important;align-items:center!important;justify-items:start!important;width:100%!important;min-width:0!important;gap:7px 10px!important}.app-shell .line-price{font-size:13px!important}.app-shell .quantity-control{grid-column:2!important;grid-row:1!important;gap:7px!important}.app-shell .quantity-button{width:27px!important;height:27px!important}.app-shell .remove-button{grid-column:1!important;grid-row:2!important}.app-shell .summary-card{padding:17px!important;border-radius:17px!important}.app-shell .summary-top{padding-bottom:13px!important}.app-shell .summary-icon{width:39px!important;height:39px!important}.app-shell .summary-title{font-size:17px!important}.app-shell .summary-row{padding:8px 0!important;font-size:11px!important}.app-shell .summary-total{padding:13px!important}.app-shell .total-price{font-size:23px!important}.app-shell .checkout-button{min-height:51px!important;font-size:14px!important}.app-shell .security-note{margin:10px 0!important}.app-shell .summary-footnote{display:none!important}.app-shell .checkout-only-grid{margin-bottom:35px!important}.app-shell .checkout-card{padding:20px 15px!important;border-radius:19px!important}.app-shell .customer-form{grid-template-columns:1fr!important;gap:13px!important}.app-shell .form-field--full{grid-column:auto!important}.app-shell .delivery-map{height:230px!important}.app-shell .review-details{grid-template-columns:95px minmax(0,1fr)!important;font-size:11px!important}.app-shell .review-block{padding:14px!important}.app-shell .review-total--grand strong{font-size:19px!important}}
        @media(prefers-reduced-motion:reduce){.app-shell .cart-item{animation:none!important}.app-shell .checkout-button{transition:none!important}}
      `}</style>

      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand-lockup" data-testid="brand-lockup">
            <BrandMark />
            <div>
              <div className="brand-arabic">عبود بروستر</div>
              <div className="brand-english">ABOUD BROASTER</div>
            </div>
          </div>
          <nav className="topbar-nav" aria-label="التنقل الرئيسي">
            <button type="button" className="topbar-link topbar-link--active" onClick={scrollToMenu}>القائمة</button>
            <button type="button" className="topbar-link" onClick={scrollToCart}>السلة</button>
          </nav>
          <div className="header-actions">
            <button type="button" className="header-action cart-action" onClick={scrollToCart} aria-label="الانتقال إلى السلة" data-testid="button-header-cart">
              <ShoppingBag size={19} strokeWidth={1.8} />
              {totalItems > 0 && <span className="cart-count" data-testid="text-cart-count">{totalItems}</span>}
            </button>
          </div>
        </div>
      </header>

      <main className="page-wrap">
        <section className="premium-hero" aria-label="عبود بروستر">
          <div className="premium-hero-copy">
            <span className="premium-hero-badge"><Flame size={15} /> نكهة تستحق التجربة</span>
            <p className="premium-hero-overline">ABOUD BROASTER · SANAA</p>
            <h1>قرمشة عبوυ<br /><em>توصلك لبابك.</em></h1>
            <p className="premium-hero-description">وجبات طازجɡ نكهة غنيɡ وطلبك يوصل بكل سهولة. اختر من قائمتنا واستمتع.</p>
            <div className="premium-hero-actions">
              <button type="button" className="premium-hero-cta" onClick={scrollToMenu}>اكتشف القائمة <ArrowLeft size={17} /></button>
              <span className="premium-hero-delivery"><MapPin size={16} /> التوصيل داخل صنعاء</span>
            </div>
            <div className="premium-hero-stats">
              <span><strong>طازج</strong><small>يُحضّر عند الطلب</small></span>
              <span><strong>سريع</strong><small>طلب بخطوات بسيطة</small></span>
              <span><strong>لذيذ</strong><small>نكهة عبود المميزة</small></span>
            </div>
          </div>
          <div className="premium-hero-visual">
            <div className="premium-hero-glow" />
            <img src={getCategoryImageUrl('broast')} alt="وجبة بروست من عبود" fetchPriority="high" />
            <span className="premium-hero-stamp"><b>ABOUD</b><small>FRESH · CRISPY</small></span>
          </div>
          <div className="premium-hero-bottom"><span>طعم يجمعنا</span><span>01 / ABOUD EXPERIENCE</span></div>
        </section>
        <section className="intro" aria-labelledby="page-title">
          <div>
            <div className="eyebrow"><span className="eyebrow-line" /> من مطبخ عبود إلى بابك</div>
            <h1 className="page-title" id="page-title">مطعم عبود بروستر</h1>
            <p className="page-subtitle">طعم يستاهل التجربة — اختر وجبتك واطلبها بسهولة.</p>
          </div>
          <div className="intro-actions">
            <div className="order-chip" data-testid="status-order-time">
              <span>وقت التحضير المتوقع</span>
              <strong>٢٥ — ٣٥ دقيقة</strong>
            </div>
            <button type="button" className="intro-order-button" onClick={scrollToMenu}>اطلب الآن <ArrowLeft size={16} /></button>
          </div>
        </section>

        <section className="menu-section" id="menu-section" aria-labelledby="menu-title">
          <div className="menu-heading">
            <div>
              <div className="section-kicker">قائمة عبود</div>
              <h2 className="menu-title" id="menu-title">{selectedCategory ? 'اختر من أصناف القسم' : 'كل الطعم في مكان واحد'}</h2>
            </div>
            <div className="menu-heading-meta">
              <span>{selectedCategory ? storefrontProducts.filter((product) => product.category === selectedCategory).length : storefrontProducts.length} صنف</span>
            </div>
          </div>

          {selectedCategory === null && (
            <label className="menu-search">
              <Search size={18} aria-hidden="true" />
              <input
                type="search"
                value={searchQuery}
                onChange={(event) => {
                  setSearchQuery(event.target.value);
                  setSelectedCategory(null);
                }}
                placeholder="ابحث عن وجبتك..."
                aria-label="ابحث عن وجبة"
                data-testid="input-menu-search"
              />
              {searchQuery && <button type="button" onClick={() => setSearchQuery('')} aria-label="مسح البحث"><X size={16} /></button>}
            </label>
          )}

          {selectedCategory === null && normalizedSearch ? (
            searchResults.length > 0 ? (
              <div className="menu-grid menu-search-results" aria-live="polite">
                {searchResults.map((product) => (
                  <MenuCard
                    key={product.id}
                    product={product}
                    quantity={cartQuantities.get(product.id) ?? 0}
                    onAdd={addToCart}
                    onOpenImage={setImagePreviewCategory}
                  />
                ))}
              </div>
            ) : (
              <p className="menu-search-empty" role="status">لم نجد وجبة بهذا الاسم</p>
            )
          ) : selectedCategory === null ? (
            <div className="reference-menu-layout">
              <div className="reference-category-strip" aria-label="تصنيفات القائمة">
                <button type="button" className="reference-category-pill is-active" onClick={backToCategories}>الكل</button>
                {categories.map((category) => (
                  <button
                    key={category.id}
                    type="button"
                    className="reference-category-pill"
                    onClick={() => openCategory(category.id)}
                    data-testid={`button-category-${category.id}`}
                  >
                    {category.name}
                  </button>
                ))}
              </div>
              <div className="reference-products-grid" aria-label="جميع المنتجات">
                {storefrontProducts.map((product) => (
                  <MenuCard
                    key={product.id}
                    product={product}
                    quantity={cartQuantities.get(product.id) ?? 0}
                    onAdd={addToCart}
                    onOpenImage={setImagePreviewCategory}
                  />
                ))}
              </div>
            </div>
          ) : (
            <div className="selected-category-view">
              <button type="button" className="all-categories-button" onClick={backToCategories} data-testid="button-all-categories">
                <ArrowLeft size={17} />
                جميع الأقسام
              </button>
              <div className="menu-categories">
                {categories.filter((category) => category.id === selectedCategory).map((category) => (
                  <MenuSection
                    key={category.id}
                    category={category}
                    products={storefrontProducts.filter((product) => product.category === category.id && (!normalizedSearch || `${product.name} ${product.description}`.toLocaleLowerCase('ar').includes(normalizedSearch)))}
                    cartQuantities={cartQuantities}
                    onAdd={addToCart}
                    onOpenImage={setImagePreviewCategory}
                  />
                ))}
              </div>
            </div>
          )}
        </section>

        {checkoutStep !== 'cart' && (
          <>
            <div className="cart-divider">
              <span>إكمال الطلب</span>
              <div />
            </div>
            <div className={`content-grid checkout-only-grid checkout-workspace checkout-workspace--${checkoutStep}`}>
              <div className="checkout-main-column">
                {checkoutStep === 'location' ? (
                  <LocationStep
                    customer={customer}
                    customerError={customerError}
                    location={deliveryLocation}
                    locationError={locationError}
                    locationStatus={locationStatus}
                    onCustomerChange={handleCustomerChange}
                    onLocate={locateCustomer}
                    onConfirm={confirmLocation}
                    onBack={backToCart}
                  />
                ) : deliveryLocation ? (
                  <OrderReview
                    customer={customer}
                    items={items}
                    location={deliveryLocation}
                    total={total}
                    subtotal={subtotal}
                    delivery={delivery}
                    orderNumber={orderNumber}
                    isSending={isSendingOrder}
                    sendError={sendError}
                    canRetry={canRetry}
                    onSend={sendOrderToTelegram}
                    onBack={backToLocation}
                  />
                ) : null}
              </div>
              <aside className="checkout-aside" aria-label="ملخص الطلب">
                <div className="checkout-aside-glow" />
                <div className="checkout-aside-heading">
                  <span className="checkout-aside-icon"><ShoppingBag size={21} /></span>
                  <div><strong>{checkoutStep === 'location' ? 'تفاصيل الطلب' : 'ملخص الطلب'}</strong><small>{totalItems} منتجات في السلة</small></div>
                </div>
                <div className="checkout-aside-items">
                  {items.map((item) => (
                    <div className="checkout-aside-item" key={item.id}>
                      <span>{item.name} <b>×{item.quantity}</b></span>
                      <strong>{formatPrice(item.price * item.quantity)} <small>ر.ي</small></strong>
                    </div>
                  ))}
                </div>
                <div className="checkout-aside-line"><span>إجمالي المنتجات</span><strong>{formatPrice(subtotal)} <small>ر.ي</small></strong></div>
                <div className="checkout-aside-line"><span>رسوم التوصيل</span><strong>{formatPrice(delivery)} <small>ر.ي</small></strong></div>
                <div className="checkout-aside-total"><div><span>الإجمالي النهائي</span><small>شامل رسوم التوصيل</small></div><strong>{formatPrice(total)} <small>ر.ي</small></strong></div>
                <div className="checkout-aside-progress">
                  <span className="checkout-step-label">{checkoutStep === 'location' ? 'تفاصيل الطلب' : 'ملخص الطلب'}</span>
                </div>
                <p className="checkout-aside-secure"><ShieldCheck size={16} /> بياناتك وموقعك تستخدم لتوصيل طلبك فقط.</p>
                <p className="checkout-aside-brand">ABOUD BROASTER <span>•</span> صنعاء</p>
              </aside>
            </div>
          </>
        )}
      </main>
      <footer className="site-footer">
        <span>مطعم عبود بروستر</span>
        <a href={`tel:${SUPPORT_PHONE}`}>للاستفسار والتواصل: {SUPPORT_PHONE}</a>
      </footer>
      {orderSucceeded && trackedOrder && (
        <div className="order-tracking-overlay" role="dialog" aria-modal="true" aria-labelledby="order-tracking-title" data-testid="order-success">
          <section className="order-tracking-page tracking-reference-layout">
            <button type="button" className="tracking-close" onClick={finishOrderSuccess} aria-label="العودة إلى القائمة"><X size={19} /></button>

            <div className="tracking-hero-art tracking-hero-art--received" aria-hidden="true">
              <div className="tracking-hero-arch"><span className="tracking-hero-person">👨‍🍳</span><span className="tracking-hero-phone">✓</span></div>
            </div>

            <div className="tracking-heading tracking-heading--reference">
              <h2 id="order-tracking-title">{trackedOrder.status === 'cancelled' ? 'تم إلغاء الطلب' : trackedOrder.status === 'delivered' ? 'تم تسليم طلبك' : trackedOrder.status === 'sending' ? 'استلم موظف التوصيل طلبك' : trackedOrder.status === 'ready' ? 'طلبك جاهز للتسليم' : trackedOrder.status === 'preparing' ? 'طلبك قيد التحضير' : 'تم تأكيد طلبك'}</h2>
              <p>{trackedOrder.status === 'cancelled' ? 'تم تحديث حالة الطلب إلى ملغي. يرجى التواصل مع المطعم لأي استفسار.' : trackedOrder.status === 'delivered' ? 'بالعافية! تم تسجيل تسليم طلبك بنجاح.' : trackedOrder.status === 'sending' ? 'استلم موظف التوصيل طلبك وهو في طريقه إليك.' : trackedOrder.status === 'ready' ? 'طلبك جاهҡ ويتم تجهيزه للتسليم إليك.' : trackedOrder.status === 'preparing' ? 'مطبخ عبود بروستر يعمل على تجهيز طلبك الآن.' : 'طلبك وصل إلى نظام المطعم، وسيبدأ المطبخ تجهيزه قريباً.'}</p>
              <div className="tracking-order-number">رقم الطلب: <strong>#{trackedOrder.orderNumber}</strong></div>
            </div>

            <div className="tracking-progress-line" aria-label="مراحل الطلب">
              {([
                { status: 'received', label: 'تم الاستلام', icon: <ClipboardCheck size={15} /> },
                { status: 'preparing', label: 'قيد التحضير', icon: <CookingPot size={15} /> },
                { status: 'ready', label: 'جاهز للتسليم', icon: <Bike size={15} /> },
  { status: 'sending', label: 'مع موظف التوصيل', icon: <Bike size={15} /> },
                { status: 'delivered', label: 'تم التسليم', icon: <House size={15} /> },
              ] as const).map((stage, index) => {
                const currentIndex = ['received', 'preparing', 'ready', 'sending', 'delivered'].indexOf(trackedOrder.status);
                const completed = trackedOrder.status !== 'cancelled' && currentIndex >= index;
                return (
                  <Fragment key={stage.status}>
                    <div className={`tracking-progress-step ${completed ? 'is-active' : ''} ${trackedOrder.status === stage.status ? 'is-current' : ''}`}>
                      <span>{stage.icon}</span><small>{stage.label}</small>
                    </div>
                    {index < 3 && <i className={completed && currentIndex > index ? 'is-active' : ''} />}
                  </Fragment>
                );
              })}
            </div>
            <div className={`tracking-live-status ${trackedOrder.status === 'cancelled' ? 'is-cancelled' : ''}`} role="status" aria-live="polite">
              <span className="tracking-live-dot" />
              <div>
                <strong>{trackedOrder.status === 'cancelled' ? 'حالة الطلب: ملغي' : trackedOrder.status === 'delivered' ? 'حالة الطلب: تم التسليم' : trackedOrder.status === 'sending' ? 'حالة الطلب: استلمه موظف التوصيل' : trackedOrder.status === 'ready' ? 'حالة الطلب: جاهز للتسليم' : trackedOrder.status === 'preparing' ? 'حالة الطلب: قيد التحضير' : 'حالة الطلب: تم الاستلام'}</strong>
                <small>{trackedOrder.status === 'cancelled' ? 'للمساعدة يرجى التواصل مع المطعم.' : 'يتم تحديث الحالة تلقائياً من نظام المطعم والتوصيل كل عدة ثوانٍ.'}</small>
              </div>
              {trackedOrder.status !== 'cancelled' && <span className="tracking-live-pulse">مباشر</span>}
            </div>

            <section className="tracking-info-card tracking-delivery-card tracking-reference-card">
              <div className="tracking-card-heading"><div><MapPin size={16} /><h3>تفاصيل التوصيل</h3></div><span>#{trackedOrder.orderNumber}</span></div>
              <div className="tracking-route-row"><span className="tracking-route-pin tracking-route-pin--from">●</span><div><small>من المطعم</small><strong>عبود بروستر</strong></div></div>
              <div className="tracking-route-row"><span className="tracking-route-pin">●</span><div><small>التوصيل إلى</small><strong>{trackedOrder.customer.name}</strong><p>{trackedOrder.customer.address || 'لم يتم تحديد العنوان بعد'}</p><b dir="ltr">{trackedOrder.customer.phone}</b></div></div>
              <a className="tracking-map-link" href={`https://www.google.com/maps?q=${trackedOrder.location.latitude},${trackedOrder.location.longitude}`} target="_blank" rel="noreferrer"><MapPin size={14} /> عرض موقع التوصيل <ArrowLeft size={14} /></a>
            </section>

            <section className="tracking-info-card tracking-summary-card tracking-reference-card">
              <div className="tracking-summary-preview">
                <div><strong>ملخص الطلب</strong><small>{trackedOrder.items.reduce((sum, item) => sum + item.quantity, 0)} أصناف · {formatPrice(trackedOrder.total)} ر.ي</small></div>
                <strong>{formatPrice(trackedOrder.total)} <small>ر.ي</small></strong>
              </div>
              <button type="button" className="tracking-summary-toggle tracking-summary-toggle--reference" onClick={() => setIsOrderSummaryExpanded((value) => !value)} aria-expanded={isOrderSummaryExpanded}>
                <span>{isOrderSummaryExpanded ? 'إخفاء تفاصيل الطلب' : 'عرض تفاصيل الطلب'}</span><b className={isOrderSummaryExpanded ? 'is-expanded' : ''}>⌄</b>
              </button>
              {isOrderSummaryExpanded && (
                <div className="tracking-summary-content">
                  {trackedOrder.items.map((item) => (
                    <div className="tracking-order-line" key={item.id}><span>{item.name} <b>× {item.quantity}</b></span><strong>{formatPrice(item.price * item.quantity)} ر.ي</strong></div>
                  ))}
                  <div className="tracking-order-line"><span>المجموع الفرعي</span><strong>{formatPrice(trackedOrder.subtotal)} ر.ي</strong></div>
                  <div className="tracking-order-line"><span>رسوم التوصيل</span><strong>{formatPrice(trackedOrder.delivery)} ر.ي</strong></div>
                  <div className="tracking-order-line tracking-order-grand"><span>الإجمالي عند الاستلام</span><strong>{formatPrice(trackedOrder.total)} ر.ي</strong></div>
                  {trackedOrder.customer.notes && <p className="tracking-customer-notes">ملاحظاتك: {trackedOrder.customer.notes}</p>}
                </div>
              )}
            </section>

            <div className="tracking-reference-footer"><span><ShieldCheck size={14} /> الدفع عند الاستلام</span><button type="button" onClick={finishOrderSuccess}>العودة إلى قائمة الطعام</button></div>
          </section>
        </div>
      )}
      {imagePreviewCategory && (
        <div
          className="image-preview-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="عرض صورة الوجبة"
          onClick={() => setImagePreviewCategory(null)}
        >
          <button type="button" className="image-preview-close" onClick={() => setImagePreviewCategory(null)} aria-label="إغلاق الصورة"><X size={20} /></button>
          <img
            src={getCategoryImageUrl(imagePreviewCategory)}
            alt={`صورة ${categories.find((item) => item.id === imagePreviewCategory)?.name ?? 'ط§ظ„ظˆط¬ط¨ط©'}`}
            onClick={(event) => event.stopPropagation()}
          />
        </div>
      )}
      {isCartOpen && checkoutStep === 'cart' && (
        <div className="cart-overlay" role="dialog" aria-modal="true" aria-labelledby="cart-title" data-testid="cart-dialog">
          <button type="button" className="cart-overlay-backdrop" onClick={() => setIsCartOpen(false)} aria-label="إغلاق السلة" />
          <div className="cart-drawer">
            <div className="cart-drawer-header">
              <span>راجع طلبك قبل الإتمام</span>
              <button type="button" className="drawer-close-button" onClick={() => setIsCartOpen(false)} data-testid="button-close-cart">
                <X size={16} />
                متابعة التسوق
              </button>
            </div>
            <div className="content-grid cart-overlay-grid">
              <section className="cart-panel" id="cart-panel" aria-labelledby="cart-title">
                <div className="panel-heading">
                  <div className="panel-heading-title">
                    <h2 className="panel-title" id="cart-title">🛒 سلة طلبك</h2>
                    {!isLoading && <span className="items-count" data-testid="text-item-count">{totalItems} أصناف</span>}
                  </div>
                  {items.length > 0 && !isLoading && (
                    <button type="button" className="clear-button" onClick={clearCart} data-testid="button-clear-cart">
                      <Trash2 size={14} />
                      تفريغ السلة
                    </button>
                  )}
                </div>

                {notice && <div className="inline-notice" role="status" aria-live="polite" data-testid="status-cart-notice"><Check size={15} /><span>{notice}</span><button type="button" onClick={() => setNotice('')} aria-label="إغلاق التنبيه" data-testid="button-dismiss-notice"><X size={14} /></button></div>}

                {isLoading ? <LoadingCart /> : items.length === 0 ? (
                  <div className="empty-state" data-testid="status-empty-cart">
                    <div>
                      <div className="empty-plate"><ShoppingBag size={31} strokeWidth={1.5} /></div>
                      <h3 className="empty-title">السلة فارغة</h3>
                      <p className="empty-text">خلّها بداية طيّبة. اختر وجبتك المفضلة من القائمة أعلاه.</p>
                      <button type="button" className="empty-cta" onClick={continueShopping} data-testid="button-empty-continue-shopping">العودة إلى القائمة</button>
                    </div>
                  </div>
                ) : (
                  <div>
                    {items.map((item, index) => (
                      <div key={item.id} style={{ animationDelay: `${index * 70}ms` }}>
                        <CartItemRow item={item} onChangeQuantity={changeQuantity} onRemove={removeItem} />
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <aside className="summary-card" aria-labelledby="summary-title">
                <div className="summary-top">
                  <div className="summary-icon"><CreditCard size={18} strokeWidth={1.8} /></div>
                  <h2 className="summary-title" id="summary-title">إجمالي الطلب</h2>
                </div>

                <div className="summary-rows">
                  <div className="summary-row"><span>إجمالي المنتجات</span><span className="summary-value" data-testid="text-subtotal">{formatPrice(subtotal)} ر.ي</span></div>
                  <div className="summary-row"><span>رسوم التوصيل</span><span className="summary-value" data-testid="text-delivery">{delivery === 0 ? 'مجاني' : `${formatPrice(delivery)} ر.ي`}</span></div>
                  <div className="summary-row"><span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><MapPin size={13} /> إلى بابك</span><span style={{ color: 'hsl(var(--accent))' }}>صنعاء</span></div>
                </div>

                <div className="summary-total">
                  <div className="total-label">الإجمالي <small>شامل رسوم التوصيل</small></div>
                  <div className="total-price" data-testid="text-total">{formatPrice(total)} <small style={{ fontFamily: 'var(--app-font-sans)', fontSize: '.62rem' }}>ر.ي</small></div>
                </div>

                <button type="button" className="checkout-button" onClick={handleCheckout} disabled={items.length === 0} data-testid="button-checkout">
                  إتمام الطلب
                  <ArrowLeft size={17} />
                </button>
                <p className="security-note"><ShieldCheck size={14} /> بياناتك محفوظɡ والدفع عند الاستلام</p>

                {installEvent && !installDismissed && (
                  <div className="install-banner" data-testid="banner-install-app">
                    <div className="install-icon"><Smartphone size={17} /></div>
                    <div className="install-copy"><strong>خلّ عبود أقرب لك</strong><span>ثبّت التطبيق واطلب أسرع المرة الجاية</span></div>
                    <button type="button" className="install-button" onClick={installApp} data-testid="button-install-app">تثبيت</button>
                    <button type="button" className="dismiss-install" onClick={() => setInstallDismissed(true)} aria-label="إخفاء اقتراح التثبيت" data-testid="button-dismiss-install"><X size={14} /></button>
                  </div>
                )}

                <div className="summary-footnote"><Utensils size={13} /> كل وجبة تنطبخ عند الطلب وبحب</div>
              </aside>
            </div>
          </div>
        </div>
      )}
      {items.length > 0 && (
      <div className={`floating-cart-wrap ${checkoutStep !== 'cart' || orderSucceeded ? 'floating-cart-wrap--checkout' : ''}`}>
        <button
          type="button"
          className={`floating-cart ${cartPulse ? 'floating-cart--bump' : ''}`}
          onClick={scrollToCart}
          aria-label={items.length === 0 ? '����� �����' : `فتح السلɡ ${totalItems} منتجاʡ الإجمالي ${formatPrice(total)} ريال`}
          data-testid="button-floating-cart"
        >
          <span className="floating-cart-icon"><ShoppingBag size={20} strokeWidth={1.9} /></span>
          <span className="floating-cart-copy">
            <strong>سلة طلبك</strong>
            <span>{totalItems} أصناف</span>
          </span>
          <span className="floating-cart-total">{formatPrice(total)} <small>ر.ي</small></span>
        </button>
      </div>
      )}
    </div>
  );
}

function Router() {
  return (
    <RoutedErrorBoundary>
      <Switch>
        <Route path="/" component={Home} />
        <Route path="/admin" component={AdminPage} />
        <Route path="/kitchen" component={KitchenPage} />
          <Route path="/delivery" component={DeliveryPage} />
        <Route path="/admin/products" component={ProductsPage} />
        <Route path="/admin/finance" component={FinancePage} />
        <Route path="/admin/inventory" component={InventoryPage} />
        <Route path="/admin/staff" component={StaffPage} />
        <Route path="/admin/payroll" component={PayrollPage} />
        <Route path="/admin/hr" component={HRDashboard} />
        <Route path="/admin/analytics" component={AnalyticsPage} />
        <Route path="/admin/assistant" component={AssistantPage} />
        <Route path="/staff" component={StaffPortal} />
        <Route component={NotFound} />
      </Switch>
    </RoutedErrorBoundary>
  );
}

function RoutedErrorBoundary({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  return <ErrorBoundary resetKey={location}>{children}</ErrorBoundary>;
}

function App() {
  const queryClient = useMemo(() => new QueryClient(), []);
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, '')}>
          <Router />
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
