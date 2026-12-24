// @vitest-environment jsdom
import '../support/dom';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ApiClientError } from '@hunchlabs/api-client';
import { SellerDisclosure } from '@/components/public/seller-disclosure';
import { ModerationFeedback } from '@/components/seller/products/submit-section';
import { Notice, QueryState } from '@/components/seller/ui';
import { isNotAvailableYet } from '@/lib/api/errors';
import { BATCH } from './fixtures';

describe('SellerDisclosure (CP E-Com Rules 5(3), food pilot)', () => {
  it('shows the FSSAI licence and the grievance officer with designation, email and phone', () => {
    render(<SellerDisclosure seller={{ ...BATCH.seller, grievanceOfficerDesignation: 'Head of Customer Care' }} />);
    expect(screen.getByText('FSSAI licence no.')).toBeTruthy();
    expect(screen.getByText('11224333000123')).toBeTruthy();
    expect(screen.getByText(/Head of Customer Care/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'grievance@milletco.example' }).getAttribute('href')).toBe('mailto:grievance@milletco.example');
    expect(screen.getByRole('link', { name: '+91 98765 43211' }).getAttribute('href')).toBe('tel:+919876543211');
    // Customer care stays separate from the grievance line.
    expect(screen.getByRole('link', { name: '+91 98765 43210' }).getAttribute('href')).toBe('tel:+919876543210');
  });

  it('leaves out what the seller has not given instead of showing blanks', () => {
    render(<SellerDisclosure seller={{ ...BATCH.seller, fssaiLicenceNumber: null, grievancePhoneE164: null, grievanceOfficerDesignation: null }} />);
    expect(screen.queryByText('FSSAI licence no.')).toBeNull();
    expect(screen.queryByRole('link', { name: '+91 98765 43211' })).toBeNull();
    expect(screen.getByText('Asha Rao')).toBeTruthy();
  });

  it('takes a unique heading id so checkout can render it next to other sections', () => {
    render(<SellerDisclosure seller={BATCH.seller} headingId="checkout-seller" />);
    expect(screen.getByRole('region', { name: 'Sold by' }).getAttribute('aria-labelledby')).toBe('checkout-seller');
  });
});

describe('deferred endpoints show "not available yet" instead of failing', () => {
  const missingRoute = new ApiClientError({ status: 404, code: 'NOT_FOUND', message: 'Cannot GET /v1/batches/x/updates' });
  const notImplemented = new ApiClientError({ status: 501, code: 'INTERNAL_ERROR', message: 'Not implemented' });

  it('only 404 and 501 answers count as not available yet', () => {
    expect(isNotAvailableYet(missingRoute)).toBe(true);
    expect(isNotAvailableYet(notImplemented)).toBe(true);
    expect(isNotAvailableYet(new ApiClientError({ status: 0, code: 'SERVICE_UNAVAILABLE', message: 'offline', network: true }))).toBe(false);
    expect(isNotAvailableYet(new ApiClientError({ status: 500, code: 'INTERNAL_ERROR', message: 'boom' }))).toBe(false);
    expect(isNotAvailableYet(new Error('nope'))).toBe(false);
  });

  it('QueryState renders the note in place of the error panel', () => {
    render(
      <QueryState query={{ data: undefined, error: notImplemented, loading: false, reload: () => undefined }} unavailable="Production updates aren't available yet.">
        {() => <p>rows</p>}
      </QueryState>,
    );
    expect(screen.getByRole('status').textContent).toContain("Production updates aren't available yet.");
    expect(screen.queryByText("This didn't load")).toBeNull();
    expect(screen.queryByText('rows')).toBeNull();
  });

  it('QueryState still reports real failures', () => {
    render(
      <QueryState query={{ data: undefined, error: new ApiClientError({ status: 500, code: 'INTERNAL_ERROR', message: 'boom' }), loading: false, reload: () => undefined }} unavailable="Not yet.">
        {() => <p>rows</p>}
      </QueryState>,
    );
    expect(screen.getByText("This didn't load")).toBeTruthy();
  });

  it('Notice swaps a 404 for the unavailable copy only when the caller opts in', () => {
    const { rerender } = render(<Notice error={missingRoute} unavailable="Posting updates isn't available yet." />);
    expect(screen.getByRole('status').textContent).toContain("Posting updates isn't available yet.");
    expect(screen.queryByText(/Reference:/)).toBeNull();
    rerender(<Notice error={missingRoute} />);
    expect(screen.getByRole('alert').textContent).toContain("We couldn't find that");
  });
});

describe('ModerationFeedback reads the review outcome from status (no seller moderation route)', () => {
  it('explains requested changes and rejection without inventing reviewer notes', () => {
    const { container, rerender } = render(<ModerationFeedback subject="product" status="CHANGES_REQUESTED" />);
    expect(container.textContent).toContain('A reviewer asked for changes to this listing.');
    rerender(<ModerationFeedback subject="batch" status="REJECTED" />);
    expect(container.textContent).toContain('A reviewer rejected this batch');
    rerender(<ModerationFeedback subject="batch" status="APPROVED" />);
    expect(container.textContent).toBe('');
  });
});
