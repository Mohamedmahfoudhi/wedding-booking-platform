import { CallHandler, ExecutionContext, Injectable, Logger, NestInterceptor } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Observable, tap } from 'rxjs';
import { Request } from 'express';
import { AdminAuditLog } from '../../database/entities/admin-audit-log.entity';
import { User, UserRole } from '../../database/entities/user.entity';

const LABELS: Record<string, string> = {
  'PATCH /admin/users/:id': 'Updated a user',
  'DELETE /admin/users/:id': 'Deleted a user',
  'PATCH /admin/providers/:id/verify': 'Changed provider verification',
  'PATCH /admin/providers/:id/feature': 'Changed provider featuring',
  'POST /admin/services/:id/approve': 'Approved a service',
  'POST /admin/services/:id/reject': 'Rejected a service',
  'PATCH /admin/services/:id/feature': 'Changed service featuring',
  'PATCH /admin/services/:id/toggle-featured': 'Changed service featuring',
  'DELETE /admin/services/:id': 'Deleted a service',
  'PATCH /admin/reviews/:id/visibility': 'Changed review visibility',
  'DELETE /admin/reviews/:id': 'Deleted a review',
  'POST /admin/jobs/booking-automation': 'Ran booking automation',
  'POST /admin/jobs/review-reminders': 'Ran review reminders',
  'PATCH /admin/billing/plans/:code': 'Edited a plan',
  'PATCH /admin/billing/settings': 'Edited billing settings',
  'POST /admin/billing/invoices/:id/mark-paid': 'Marked an invoice paid',
  'POST /admin/billing/invoices/:id/cancel': 'Cancelled an invoice',
  'POST /admin/billing/run-daily': 'Ran billing job',
  'POST /categories': 'Created a category',
  'PATCH /categories/:id': 'Edited a category',
  'DELETE /categories/:id': 'Deleted a category',
};

const SENSITIVE = /password|token|secret/i;

const clean = (body: unknown): Record<string, unknown> | null => {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const entries = Object.entries(body as Record<string, unknown>).filter(([k]) => !SENSITIVE.test(k));
  return entries.length ? Object.fromEntries(entries) : null;
};

/**
 * Records every successful change an admin makes (non-GET requests) so the
 * team can answer "who did this, and when". Never blocks the request.
 */
@Injectable()
export class AdminAuditInterceptor implements NestInterceptor {
  private readonly logger = new Logger(AdminAuditInterceptor.name);

  constructor(
    @InjectRepository(AdminAuditLog)
    private readonly auditRepository: Repository<AdminAuditLog>,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<Request & { user?: User }>();
    const user = request.user;
    if (request.method === 'GET' || !user || user.role !== UserRole.ADMIN) {
      return next.handle();
    }

    const routePath = String((request.route as { path?: string } | undefined)?.path ?? request.path)
      .replace(/^\/api(?=\/)/, '');
    const route = `${request.method} ${routePath}`;
    const targetId = (request.params?.id ?? request.params?.code ?? null) as string | null;

    return next.handle().pipe(
      tap(() => {
        this.auditRepository
          .save(
            this.auditRepository.create({
              actorId: user.id,
              actorEmail: user.email,
              action: LABELS[route] ?? route,
              route,
              targetId,
              details: clean(request.body),
            }),
          )
          .catch((error) => this.logger.error(`Audit log failed for ${route}: ${(error as Error).message}`));
      }),
    );
  }
}
