export type UserRole = 'customer' | 'seller' | 'admin';

export type OrderStatus =
  | 'Order Placed'
  | 'Confirmed'
  | 'Processing'
  | 'Packed'
  | 'Shipped'
  | 'Out for Delivery'
  | 'Delivered'
  | 'Cancelled'
  | 'Returned'
  | 'Refunded';

export type PaymentMethod = 'COD' | 'UPI' | 'CARD' | 'NETBANKING' | 'RAZORPAY';

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  emailVerified: boolean;
  authProvider: string;
  phone?: string;
  createdAt: number;
  seller?: SellerProfile | null;
}

export interface SellerProfile {
  id: string;
  userId: string;
  storeName: string;
  slug: string;
  description: string;
  gstin: string;
  status: 'pending' | 'approved' | 'suspended';
  commissionRate: number;
  rating: number;
  totalSales: number;
  createdAt: number;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  description: string;
  subcategories: string[];
  attributes: string[];
  sortOrder: number;
}

export interface Brand {
  id: string;
  name: string;
  slug: string;
  tagline: string;
  featured: boolean;
}

export interface Banner {
  id: string;
  title: string;
  subtitle: string;
  ctaText: string;
  targetCategory: string;
  imageUrl: string;
  active: boolean;
  sortOrder: number;
}

export interface Product {
  id: string;
  sellerId: string;
  sellerName?: string;
  sellerRating?: number;
  categoryId: string;
  categoryName?: string;
  subcategory: string;
  brandId: string;
  brandName?: string;
  name: string;
  slug: string;
  description: string;
  originalPrice: number;
  discountedPrice: number;
  discountPercent: number;
  stock: number;
  rating: number;
  reviewCount: number;
  images: string[];
  specs: Record<string, string>;
  colors: string[];
  sizes: string[];
  deliveryInfo: string;
  returnPolicy: string;
  tags: string[];
  isDeal: boolean;
  isTrending: boolean;
  isNew: boolean;
  isDemo: boolean;
  salesCount: number;
  status: 'active' | 'inactive' | 'draft';
  createdAt: number;
}

export interface Address {
  id: string;
  userId: string;
  fullName: string;
  phone: string;
  line1: string;
  line2?: string;
  city: string;
  state: string;
  postalCode: string;
  label: string;
  isDefault: boolean;
  createdAt: number;
}

export interface CartItem {
  id: string;
  productId: string;
  quantity: number;
  selectedColor: string;
  selectedSize: string;
  product: Product;
}

export interface WishlistItem {
  id: string;
  productId: string;
  createdAt: number;
  product: Product;
}

export interface Coupon {
  id: string;
  code: string;
  discountType: 'percent' | 'flat';
  discountValue: number;
  minOrder: number;
  maxDiscount: number | null;
  active: boolean;
  expiresAt: number | null;
}

export interface TrackingStep {
  status: OrderStatus;
  timestamp: number;
  note: string;
}

export interface OrderItem {
  id: string;
  orderId: string;
  productId: string;
  sellerId: string;
  productName: string;
  productImage: string;
  selectedColor: string;
  selectedSize: string;
  quantity: number;
  unitPrice: number;
  commissionAmount: number;
}

export interface Order {
  id: string;
  orderNumber: string;
  userId: string;
  customerName?: string;
  customerEmail?: string;
  address: Address;
  deliveryOption: 'standard' | 'express';
  deliveryCharge: number;
  subtotal: number;
  discountAmount: number;
  couponCode: string | null;
  totalAmount: number;
  paymentMethod: PaymentMethod;
  paymentStatus: 'pending' | 'paid' | 'cod_due' | 'refunded';
  status: OrderStatus;
  trackingHistory: TrackingStep[];
  cancellationReason?: string | null;
  returnReason?: string | null;
  items: OrderItem[];
  createdAt: number;
  updatedAt: number;
}

export interface Review {
  id: string;
  productId: string;
  productName?: string;
  userId: string;
  userName: string;
  rating: number;
  title: string;
  comment: string;
  verifiedPurchase: boolean;
  status: 'approved' | 'pending' | 'hidden';
  createdAt: number;
}

export interface AppNotification {
  id: string;
  userId: string;
  title: string;
  message: string;
  type: 'order' | 'payment' | 'promo' | 'stock' | 'wishlist';
  isRead: boolean;
  link?: string;
  createdAt: number;
}
