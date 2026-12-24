import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  assertBatchTransition,
  assertLegacyCampaignTransition,
  assertPreorderTransition,
  BATCH_STATUSES,
  batchStateMachine,
  canTransitionBatch,
  canTransitionGrievance,
  canTransitionPayment,
  canTransitionPayout,
  canTransitionPreorder,
  canTransitionProduct,
  canTransitionRefund,
  canTransitionSellerVerification,
  canTransitionShipment,
  CHARGEBACK_STATUSES,
  defineStateMachine,
  DomainError,
  GRIEVANCE_STATUSES,
  InvalidStateTransitionError,
  MANIFEST_STATUSES,
  PAYMENT_STATUSES,
  PAYOUT_STATUSES,
  PREORDER_STATUSES,
  PRODUCT_STATUSES,
  REFUND_STATUSES,
  SELLER_VERIFICATION_STATUSES,
  SHIPMENT_STATUSES,
  STATE_MACHINES,
  type StateMachine,
  TERMS_VERSION_STATUSES,
} from '../src/index.js';

const declared: Record<keyof typeof STATE_MACHINES, readonly string[]> = {
  SellerVerification: SELLER_VERIFICATION_STATUSES,
  Product: PRODUCT_STATUSES,
  Batch: BATCH_STATUSES,
  Preorder: PREORDER_STATUSES,
  Payment: PAYMENT_STATUSES,
  Refund: REFUND_STATUSES,
  Payout: PAYOUT_STATUSES,
  Shipment: SHIPMENT_STATUSES,
  Grievance: GRIEVANCE_STATUSES,
  Manifest: MANIFEST_STATUSES,
  TermsVersion: TERMS_VERSION_STATUSES,
  Chargeback: CHARGEBACK_STATUSES,
};

describe('state machine tables', () => {
  for (const [name, machine] of Object.entries(STATE_MACHINES) as [keyof typeof STATE_MACHINES, StateMachine<string>][]) {
    describe(name, () => {
      it('declares exactly the shared status list, in order', () => {
        expect(machine.states).toEqual(declared[name]);
      });

      it('assert throws iff can() is false, for every pair', () => {
        for (const from of machine.states) {
          for (const to of machine.states) {
            if (machine.can(from, to)) {
              expect(() => machine.assert(from, to)).not.toThrow();
            } else {
              expect(() => machine.assert(from, to)).toThrow(InvalidStateTransitionError);
            }
          }
        }
      });

      it('every state is reachable from an entry state', () => {
        // Pre-order has a second entry state: PENDING_PAYMENT (HELD_UPFRONT) besides RESERVED.
        const entries = name === 'Preorder' ? ['RESERVED', 'PENDING_PAYMENT'] : [machine.states[0] ?? ''];
        const reachable = new Set<string>(entries);
        const queue = [...entries];
        while (queue.length > 0) {
          const s = queue.shift() ?? '';
          for (const next of machine.nextStates(s)) {
            if (!reachable.has(next)) {
              reachable.add(next);
              queue.push(next);
            }
          }
        }
        expect(machine.states.filter((s) => !reachable.has(s))).toEqual([]);
      });

      it('rejects unknown runtime strings without throwing a TypeError', () => {
        expect(machine.can('NOPE' as never, machine.states[0] as never)).toBe(false);
        expect(machine.nextStates('NOPE' as never)).toEqual([]);
        expect(() => machine.assert('NOPE' as never, machine.states[0] as never)).toThrow(InvalidStateTransitionError);
      });
    });
  }

  it('defineStateMachine rejects edges to undeclared states', () => {
    expect(() => defineStateMachine('X', ['A'], { A: ['B'] } as unknown as Record<'A', readonly 'A'[]>)).toThrow(DomainError);
    expect(() => defineStateMachine('X', ['A', 'B'], { A: ['B'] } as unknown as Record<'A' | 'B', readonly ('A' | 'B')[]>)).toThrow(DomainError);
  });

  it('assert/can agree on random pairs (property)', () => {
    const machines = Object.values(STATE_MACHINES) as StateMachine<string>[];
    fc.assert(
      fc.property(fc.integer({ min: 0, max: machines.length - 1 }), fc.nat(), fc.nat(), (mi, a, b) => {
        const m = machines[mi] as StateMachine<string>;
        const from = m.states[a % m.states.length] as string;
        const to = m.states[b % m.states.length] as string;
        let threw = false;
        try {
          m.assert(from, to);
        } catch (e) {
          threw = e instanceof InvalidStateTransitionError;
        }
        expect(threw).toBe(!m.can(from, to));
      }),
    );
  });
});

describe('Plan 02 §10 edges', () => {
  it('seller verification', () => {
    expect(canTransitionSellerVerification('NOT_STARTED', 'SUBMITTED')).toBe(true);
    expect(canTransitionSellerVerification('VERIFIED', 'IN_REVIEW')).toBe(true);
    expect(canTransitionSellerVerification('SUSPENDED', 'OFFBOARDED')).toBe(true);
    expect(canTransitionSellerVerification('REJECTED', 'SUBMITTED')).toBe(true);
    expect(canTransitionSellerVerification('VERIFIED', 'OFFBOARDED')).toBe(false);
    expect(canTransitionSellerVerification('NOT_STARTED', 'VERIFIED')).toBe(false);
  });

  it('product', () => {
    expect(canTransitionProduct('APPROVED', 'IN_REVIEW')).toBe(true);
    expect(canTransitionProduct('APPROVED', 'ARCHIVED')).toBe(true);
    expect(canTransitionProduct('DRAFT', 'APPROVED')).toBe(false);
  });

  it('batch happy path, failure and cancellation', () => {
    const happy = ['DRAFT', 'IN_REVIEW', 'APPROVED', 'SCHEDULED', 'LIVE', 'CLOSING', 'FUNDED', 'IN_PRODUCTION', 'DISPATCHING', 'DISPATCHED', 'DELIVERED', 'SETTLED'] as const;
    for (let i = 1; i < happy.length; i += 1) {
      expect(() => assertBatchTransition(happy[i - 1] as never, happy[i] as never)).not.toThrow();
    }
    expect(canTransitionBatch('APPROVED', 'LIVE')).toBe(true);
    expect(canTransitionBatch('LIVE', 'PAUSED') && canTransitionBatch('PAUSED', 'LIVE')).toBe(true);
    expect(canTransitionBatch('PAUSED', 'FUNDED')).toBe(true);
    expect(canTransitionBatch('FAILED', 'REFUNDING')).toBe(true);
    expect(canTransitionBatch('IN_PRODUCTION', 'REFUNDING')).toBe(true);
    expect(canTransitionBatch('CANCELLED', 'REFUNDING')).toBe(true);
    expect(canTransitionBatch('REFUNDING', 'REFUNDED')).toBe(true);
    expect(canTransitionBatch('LIVE', 'COLLECTING')).toBe(true);
    expect(canTransitionBatch('COLLECTING', 'FUNDED')).toBe(true);
    expect(canTransitionBatch('PAUSED', 'COLLECTING')).toBe(false);
    expect(canTransitionBatch('DISPATCHING', 'CANCELLED')).toBe(false);
    expect(canTransitionBatch('FAILED', 'FUNDED')).toBe(false);
    expect(batchStateMachine.isTerminal('SETTLED')).toBe(true);
    expect(batchStateMachine.isTerminal('REJECTED')).toBe(true);
    expect(batchStateMachine.isTerminal('REFUNDED')).toBe(true);
    expect(() => assertBatchTransition('SETTLED', 'REFUNDING')).toThrow('Cannot transition Batch from SETTLED to REFUNDING.');
  });

  it('pre-order', () => {
    expect(canTransitionPreorder('PENDING_PAYMENT', 'CONFIRMED')).toBe(true);
    expect(canTransitionPreorder('PAYMENT_FAILED', 'PENDING_PAYMENT')).toBe(true);
    expect(canTransitionPreorder('CONFIRMED', 'REFUNDING')).toBe(true);
    expect(canTransitionPreorder('SHIPPED', 'DELIVERY_EXCEPTION')).toBe(true);
    expect(canTransitionPreorder('DELIVERY_EXCEPTION', 'SHIPPED')).toBe(true);
    expect(canTransitionPreorder('DELIVERED', 'REFUNDING')).toBe(true);
    expect(canTransitionPreorder('RESERVED', 'CANCELLED_BY_BUYER')).toBe(true);
    expect(canTransitionPreorder('PAYMENT_REQUESTED', 'LAPSED')).toBe(true);
    expect(canTransitionPreorder('EXPIRED', 'CONFIRMED')).toBe(false);
    expect(canTransitionPreorder('COMPLETED', 'REFUNDING')).toBe(false);
    expect(() => assertPreorderTransition('REFUNDED', 'CONFIRMED')).toThrow(InvalidStateTransitionError);
  });

  it('payment, refund, payout, shipment, grievance', () => {
    expect(canTransitionPayment('CAPTURED', 'DISPUTED')).toBe(true);
    expect(canTransitionPayment('DISPUTED', 'CAPTURED')).toBe(true);
    expect(canTransitionPayment('CREATED', 'CAPTURED')).toBe(false);
    expect(canTransitionRefund('FAILED', 'PROCESSING')).toBe(true);
    expect(canTransitionRefund('MANUAL_REQUIRED', 'PROCESSED_MANUALLY')).toBe(true);
    expect(canTransitionRefund('PROCESSED', 'FAILED')).toBe(false);
    expect(canTransitionPayout('RELEASED', 'CLAWED_BACK')).toBe(true);
    expect(canTransitionPayout('AWAITING_APPROVAL', 'RELEASING')).toBe(false);
    expect(canTransitionPayout('APPROVED', 'CANCELLED')).toBe(false);
    expect(canTransitionShipment('DELIVERY_FAILED', 'RTO_IN_TRANSIT')).toBe(true);
    expect(canTransitionShipment('IN_TRANSIT', 'LOST')).toBe(true);
    expect(canTransitionShipment('DELIVERED', 'LOST')).toBe(false);
    expect(canTransitionGrievance('IN_PROGRESS', 'AWAITING_BUYER')).toBe(true);
    expect(canTransitionGrievance('AWAITING_BUYER', 'IN_PROGRESS')).toBe(true);
    expect(canTransitionGrievance('OPEN', 'ESCALATED')).toBe(true);
    expect(canTransitionGrievance('ESCALATED', 'IN_PROGRESS')).toBe(true);
    expect(canTransitionGrievance('CLOSED', 'ESCALATED')).toBe(false);
  });

  it('legacy campaign machine is unchanged', () => {
    expect(() => assertLegacyCampaignTransition('DRAFT', 'SUBMITTED')).not.toThrow();
    expect(() => assertLegacyCampaignTransition('COMPLETED', 'LIVE')).toThrow(InvalidStateTransitionError);
  });
});
