import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';

/** Plan codes are stable identifiers; names, prices and limits are admin-editable. */
export enum PlanCode {
  FREE = 'free',
  PRO = 'pro',
  PREMIUM = 'premium',
}

@Entity('subscription_plans')
export class SubscriptionPlan {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 20, unique: true })
  code: PlanCode;

  @Column({ length: 60 })
  name: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({ name: 'price_monthly', type: 'decimal', precision: 10, scale: 3, default: 0 })
  priceMonthly: number;

  // Null = unlimited
  @Column({ name: 'max_services', type: 'int', nullable: true })
  maxServices: number | null;

  // Null = unlimited
  @Column({ name: 'max_photos_per_service', type: 'int', nullable: true })
  maxPhotosPerService: number | null;

  // Higher ranks first in default (relevance) search ordering
  @Column({ name: 'search_boost', type: 'int', default: 0 })
  searchBoost: number;

  @Column({ name: 'is_active', default: true })
  isActive: boolean;

  @Column({ name: 'display_order', type: 'int', default: 0 })
  displayOrder: number;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
