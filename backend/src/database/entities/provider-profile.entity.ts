import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  OneToOne,
  OneToMany,
  JoinColumn,
} from 'typeorm';
import { User } from './user.entity';
import { Service } from './service.entity';
import { Booking } from './booking.entity';
import { Conversation } from './conversation.entity';
import { ProviderPayout } from './provider-payout.entity';

@Entity('provider_profiles')
export class ProviderProfile {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'user_id', unique: true })
  userId: string;

  @Column({ name: 'business_name', length: 200 })
  businessName: string;

  @Column({ unique: true, length: 200 })
  slug: string;

  @Column({ type: 'text', nullable: true })
  description: string;

  @Column({ length: 500, nullable: true })
  logo: string;

  @Column({ name: 'cover_image', length: 500, nullable: true })
  coverImage: string;

  // Social profiles (full URLs or handles), shown on the public profile
  @Column({ type: 'varchar', length: 255, nullable: true })
  instagram: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  facebook: string | null;

  @Column({ length: 20, nullable: true })
  phone: string;

  @Column({ length: 255, nullable: true })
  email: string;

  @Column({ length: 255, nullable: true })
  website: string;

  @Column({ type: 'text', nullable: true })
  address: string;

  @Column({ length: 100, nullable: true })
  city: string;

  @Column({ length: 100, nullable: true })
  governorate: string;

  @Column({ type: 'decimal', precision: 10, scale: 8, nullable: true })
  latitude: number;

  @Column({ type: 'decimal', precision: 11, scale: 8, nullable: true })
  longitude: number;

  @Column({ name: 'is_verified', default: false })
  isVerified: boolean;

  @Column({ name: 'is_featured', default: false })
  isFeatured: boolean;

  // Maximum confirmed events per day across all of this provider's services
  // (a venue hosts 1, a caterer may serve several). Null = no provider-wide limit.
  @Column({ name: 'max_events_per_day', type: 'int', nullable: true })
  maxEventsPerDay: number | null;

  // Shown to couples before they book: flexible | moderate | strict
  @Column({ name: 'cancellation_policy', type: 'varchar', length: 20, default: 'moderate' })
  cancellationPolicy: string;

  // What an admin checked before granting the Verified badge (and any note)
  @Column({ name: 'verification_checklist', type: 'jsonb', nullable: true })
  verificationChecklist: Record<string, boolean> | null;

  @Column({ name: 'verification_note', type: 'text', nullable: true })
  verificationNote: string | null;

  // Subscription: plan in force and its end date (null for the free plan).
  // Kept current by BillingService (on payment) and its daily job (on expiry).
  @Column({ name: 'plan_code', type: 'varchar', length: 20, default: 'free' })
  planCode: string;

  @Column({ name: 'plan_expires_at', type: 'date', nullable: true })
  planExpiresAt: string | null;

  // Copy of the plan's searchBoost while the plan is active (search ordering)
  @Column({ name: 'search_rank', type: 'int', default: 0 })
  searchRank: number;

  @Column({ name: 'stripe_account_id', length: 255, nullable: true })
  stripeAccountId: string;

  @Column({ name: 'stripe_onboarded', default: false })
  stripeOnboarded: boolean;

  @Column({
    name: 'commission_rate',
    type: 'decimal',
    precision: 5,
    scale: 2,
    default: 10.0,
  })
  commissionRate: number;

  @Column({ name: 'total_revenue', type: 'decimal', precision: 12, scale: 3, default: 0 })
  totalRevenue: number;

  @Column({ name: 'total_bookings', default: 0 })
  totalBookings: number;

  @Column({ name: 'avg_rating', type: 'decimal', precision: 2, scale: 1, default: 0 })
  avgRating: number;

  @Column({ name: 'review_count', default: 0 })
  reviewCount: number;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;

  // Relations
  @OneToOne(() => User, (user) => user.providerProfile, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @OneToMany(() => Service, (service) => service.provider)
  services: Service[];

  @OneToMany(() => Booking, (booking) => booking.provider)
  bookings: Booking[];

  @OneToMany(() => Conversation, (conversation) => conversation.provider)
  conversations: Conversation[];

  @OneToMany(() => ProviderPayout, (payout) => payout.provider)
  payouts: ProviderPayout[];
}
