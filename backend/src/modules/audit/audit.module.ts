import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AdminAuditLog } from '../../database/entities/admin-audit-log.entity';
import { AdminAuditInterceptor } from './admin-audit.interceptor';

@Global()
@Module({
  imports: [TypeOrmModule.forFeature([AdminAuditLog])],
  providers: [AdminAuditInterceptor],
  exports: [AdminAuditInterceptor, TypeOrmModule],
})
export class AuditModule {}
