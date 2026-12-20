import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, Index } from 'typeorm';

/** One admin change: who did what to which record. Written by AdminAuditInterceptor. */
@Entity('admin_audit_logs')
export class AdminAuditLog {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ name: 'actor_id', type: 'uuid' })
  actorId: string;

  @Column({ name: 'actor_email', type: 'varchar', length: 255 })
  actorEmail: string;

  // Human label, e.g. "Approved service"
  @Column({ type: 'varchar', length: 100 })
  action: string;

  // Route that was called, e.g. "POST /admin/services/:id/approve"
  @Column({ type: 'varchar', length: 200 })
  route: string;

  @Index()
  @Column({ name: 'target_id', type: 'varchar', length: 100, nullable: true })
  targetId: string | null;

  // Request body, without sensitive fields
  @Column({ type: 'jsonb', nullable: true })
  details: Record<string, unknown> | null;

  @Index()
  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}
