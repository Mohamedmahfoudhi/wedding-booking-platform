import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { ProviderProfile } from './provider-profile.entity';
import { Service } from './service.entity';

export enum InvoiceKind {
  SUBSCRIPTION = 'subscription',
  FEATURED = 'featured',
}

export enum InvoiceStatus {
  PENDING = 'pending',
  PAID = 'paid',
  CANCELLED = 'cancelled',
}

/** What the platform bills a vendor: a plan period or a featured placement. */
@Entity('vendor_invoices')
export class VendorInvoice {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  // Sequential per year: INV-2026-0001
  @Column({ type: 'varchar', length: 20, unique: true })
  number: string;

  @Index()
  @Column({ name: 'provider_id' })
  providerId: string;

  @Column({ type: 'varchar', length: 20 })
  kind: InvoiceKind;

  @Column({ type: 'varchar', length: 20, default: InvoiceStatus.PENDING })
  status: InvoiceStatus;

  @Column({ length: 255 })
  description: string;

  @Column({ type: 'decimal', precision: 10, scale: 3 })
  amount: number;

  // Subscription invoices
  @Column({ name: 'plan_code', type: 'varchar', length: 20, nullable: true })
  planCode: string | null;

  @Column({ type: 'int', nullable: true })
  months: number | null;

  // Featured placement invoices
  @Column({ name: 'service_id', type: 'uuid', nullable: true })
  serviceId: string | null;

  @Column({ name: 'starts_on', type: 'date', nullable: true })
  startsOn: string | null;

  @Column({ name: 'ends_on', type: 'date', nullable: true })
  endsOn: string | null;

  // Settlement (vendors pay offline at first: transfer or cash)
  @Column({ name: 'paid_at', type: 'timestamp', nullable: true })
  paidAt: Date | null;

  @Column({ name: 'payment_method', type: 'varchar', length: 50, nullable: true })
  paymentMethod: string | null;

  @Column({ name: 'payment_reference', type: 'varchar', length: 100, nullable: true })
  paymentReference: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;

  @ManyToOne(() => ProviderProfile, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'provider_id' })
  provider: ProviderProfile;

  @ManyToOne(() => Service, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'service_id' })
  service: Service | null;
}
