/**
 * Cancellation policies a provider can choose. WeddingBook doesn't hold the
 * money, so these describe the agreement between the couple and the provider.
 * The wording is a starting point to review with the business.
 */
import { t } from '../i18n';
export const CANCELLATION_POLICIES = {
  flexible: {
    label: 'Flexible',
    summary: 'Free cancellation up to 7 days before the event. After that, the deposit is kept.',
  },
  moderate: {
    label: 'Moderate',
    summary: 'Free cancellation up to 30 days before the event. After that, the deposit is kept.',
  },
  strict: {
    label: 'Strict',
    summary:
      'The deposit is non-refundable once paid. Cancelling within 30 days of the event may cost 50% of the total.',
  },
} as const;

export type CancellationPolicy = keyof typeof CANCELLATION_POLICIES;

export function cancellationPolicy(value?: string | null) {
  const policy =
    CANCELLATION_POLICIES[(value as CancellationPolicy) ?? 'moderate'] ?? CANCELLATION_POLICIES.moderate;
  return { label: t(policy.label), summary: t(policy.summary) };
}

export const CANCELLATION_POLICY_OPTIONS = (Object.keys(CANCELLATION_POLICIES) as CancellationPolicy[]).map(
  (value) => ({ value, label: t(CANCELLATION_POLICIES[value].label) }),
);
