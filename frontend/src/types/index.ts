export enum UserRole {
  CLIENT = 'client',
  PROVIDER = 'provider',
  ADMIN = 'admin',
}

export interface User {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  phone?: string;
  avatar?: string;
  role: UserRole;
  isVerified: boolean;
  isActive: boolean;
  createdAt: string;
}

export interface ProviderProfile {
  id: string;
  userId: string;
  businessName: string;
  slug: string;
  description?: string;
  logo?: string;
  coverImage?: string;
  phone?: string;
  email?: string;
  website?: string;
  address?: string;
  city?: string;
  governorate?: string;
  latitude?: number;
  longitude?: number;
  isVerified: boolean;
  isFeatured: boolean;
  stripeAccountId?: string;
  stripeOnboarded: boolean;
  commissionRate: number;
  totalRevenue: number;
  totalBookings: number;
  avgRating: number;
  reviewCount: number;
  createdAt: string;
  user?: User;
  cancellationPolicy?: string;
  maxEventsPerDay?: number | null;
  instagram?: string | null;
  facebook?: string | null;
  verificationChecklist?: Record<string, boolean> | null;
  verificationNote?: string | null;
}

export interface Category {
  id: string;
  name: string;
  nameAr?: string;
  slug: string;
  description?: string;
  icon?: string;
  image?: string;
  displayOrder: number;
  isActive: boolean;
  serviceCount?: number;
}

export enum PriceType {
  FIXED = 'fixed',
  HOURLY = 'hourly',
  DAILY = 'daily',
  CUSTOM = 'custom',
}

export enum ServiceStatus {
  DRAFT = 'draft',
  PENDING = 'pending',
  APPROVED = 'approved',
  REJECTED = 'rejected',
}

export interface ServiceImage {
  id: string;
  url: string;
  publicId?: string;
  isPrimary: boolean;
  displayOrder: number;
}

export interface ServicePackage {
  id: string;
  name: string;
  description?: string;
  price: number;
  features?: string[];
  isPopular: boolean;
  displayOrder: number;
}

export interface Service {
  id: string;
  providerId: string;
  categoryId: string;
  name: string;
  slug: string;
  description?: string;
  shortDescription?: string;
  basePrice: number;
  priceType: PriceType;
  durationMinutes?: number;
  capacityMin?: number;
  capacityMax?: number;
  location?: string;
  isActive: boolean;
  isFeatured: boolean;
  status: ServiceStatus;
  rejectionReason?: string;
  avgRating: number;
  reviewCount: number;
  bookingCount: number;
  viewCount: number;
  createdAt: string;
  provider?: ProviderProfile;
  category?: Category;
  images?: ServiceImage[];
  packages?: ServicePackage[];
}

export enum BookingStatus {
  PENDING = 'pending',
  CONFIRMED = 'confirmed',
  IN_PROGRESS = 'in_progress',
  COMPLETED = 'completed',
  CANCELLED = 'cancelled',
  NO_SHOW = 'no_show',
}

export enum BookingSource {
  MARKETPLACE = 'marketplace',
  SAAS = 'saas',
}

export interface BookingAddon {
  id: string;
  name: string;
  price: number;
}

export interface Booking {
  id: string;
  bookingNumber: string;
  serviceId: string;
  packageId?: string;
  clientId: string;
  providerId: string;
  eventDate: string;
  startTime?: string;
  endTime?: string;
  guestCount?: number;
  eventType?: string | null;
  source: BookingSource;
  status: BookingStatus;
  subtotal: number;
  discount: number;
  total: number;
  depositAmount?: number;
  depositPaid: boolean;
  fullyPaid: boolean;
  amountPaid?: number;
  notes?: string;
  clientName?: string;
  clientEmail?: string;
  clientPhone?: string;
  cancelledBy?: string;
  cancellationReason?: string;
  cancelledAt?: string;
  createdAt: string;
  service?: Service;
  client?: User;
  provider?: ProviderProfile;
  package?: ServicePackage;
  addons?: BookingAddon[] | null;
  review?: Review | null;
}

export interface Review {
  id: string;
  bookingId: string;
  serviceId: string;
  clientId: string;
  rating: number;
  comment?: string;
  providerResponse?: string;
  responseDate?: string;
  isVisible: boolean;
  createdAt: string;
  client?: User;
  service?: Service;
}

export interface Favorite {
  id: string;
  userId: string;
  serviceId: string;
  createdAt: string;
  service?: Service;
}

export interface Conversation {
  id: string;
  clientId: string;
  providerId: string;
  serviceId?: string;
  bookingId?: string;
  lastMessageAt?: string;
  createdAt: string;
  client?: User;
  provider?: ProviderProfile;
  service?: Service;
  messages?: Message[];
}

export interface Message {
  id: string;
  conversationId: string;
  senderId: string;
  content: string;
  attachmentUrl?: string;
  isRead: boolean;
  readAt?: string;
  createdAt: string;
  sender?: User;
}

export interface Notification {
  id: string;
  userId: string;
  type: string;
  title: string;
  message: string;
  data?: Record<string, unknown>;
  isRead: boolean;
  readAt?: string;
  createdAt: string;
}

export type PaymentMethod = 'cash' | 'bank_transfer' | 'cheque' | 'card_terminal' | 'online';

export interface Payment {
  id: string;
  bookingId: string;
  stripePaymentId?: string;
  amount: number;
  currency: string;
  type: 'deposit' | 'full' | 'remaining';
  status: 'pending' | 'processing' | 'succeeded' | 'failed' | 'refunded' | 'partially_refunded';
  method?: PaymentMethod | null;
  paidAt?: string | null;
  reference?: string | null;
  note?: string | null;
  recordedById?: string | null;
  refundAmount?: number;
  refundReason?: string;
  createdAt: string;
}

export interface BookingPaymentSummary {
  total: number;
  amountPaid: number;
  balanceDue: number;
  depositAmount: number | null;
  depositPaid: boolean;
  fullyPaid: boolean;
}

export interface RecordPaymentInput {
  amount: number;
  method: Exclude<PaymentMethod, 'online'>;
  paidAt?: string;
  reference?: string;
  note?: string;
}

export interface ApiResponse<T> {
  success: boolean;
  data: T;
  message?: string;
  meta?: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export interface LoginResponse {
  message: string;
  user: User;
  accessToken: string;
  refreshToken: string;
}

export interface ServiceFilters {
  category?: string;
  city?: string;
  governorate?: string;
  priceMin?: number;
  priceMax?: number;
  ratingMin?: number;
  date?: string;
  capacity?: number;
  featured?: boolean;
  sortBy?: 'price' | 'rating' | 'reviews' | 'newest';
  sortOrder?: 'asc' | 'desc';
  page?: number;
  limit?: number;
}

// ---------- Billing (vendor subscriptions and featured placements)

export interface SubscriptionPlan {
  id: string;
  code: 'free' | 'pro' | 'premium' | string;
  name: string;
  description?: string | null;
  priceMonthly: number | string;
  maxServices: number | null;
  maxPhotosPerService: number | null;
  searchBoost: number;
  isActive: boolean;
  displayOrder: number;
}

export type InvoiceStatus = 'pending' | 'paid' | 'cancelled';

export interface VendorInvoice {
  id: string;
  number: string;
  providerId: string;
  kind: 'subscription' | 'featured';
  status: InvoiceStatus;
  description: string;
  amount: number | string;
  planCode?: string | null;
  months?: number | null;
  serviceId?: string | null;
  startsOn?: string | null;
  endsOn?: string | null;
  paidAt?: string | null;
  paymentMethod?: string | null;
  paymentReference?: string | null;
  createdAt: string;
  provider?: ProviderProfile;
  service?: Service | null;
}

export interface BillingOverview {
  plan: SubscriptionPlan;
  planExpiresAt: string | null;
  plans: SubscriptionPlan[];
  usage: { services: number; maxServices: number | null };
  invoices: VendorInvoice[];
  featured: { weeklyPrice: number; maxWeeks: number };
  monthOptions: number[];
  paymentInstructions: string;
}

export interface BillingSettings {
  featuredWeeklyPrice: number;
  featuredSlots: number;
  paymentInstructions: string;
}
