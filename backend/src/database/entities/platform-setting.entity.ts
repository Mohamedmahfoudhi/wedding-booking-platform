import { Entity, PrimaryColumn, Column, UpdateDateColumn } from 'typeorm';

/** Small admin-editable key/value settings (prices, slot counts, payment instructions). */
@Entity('platform_settings')
export class PlatformSetting {
  @PrimaryColumn({ type: 'varchar', length: 60 })
  key: string;

  @Column({ type: 'jsonb' })
  value: unknown;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
