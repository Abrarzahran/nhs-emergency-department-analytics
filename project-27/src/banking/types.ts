/** Provider-neutral shapes. Connectors turn each bank's API into these, and everything downstream (sync, dashboard) only knows these. */
import type { Pence } from '../lib/money';

export type BankErrorCode =
  | 'UNAUTHORISED'       // the sync API key is wrong or missing
  | 'NOT_CONFIGURED'     // the backend has no token for this profile
  | 'TOKEN_REJECTED'     // the bank refused the token (revoked, expired, wrong scopes)
  | 'RATE_LIMITED' | 'UPSTREAM_ERROR' | 'UPSTREAM_UNREACHABLE' | 'BAD_RESPONSE' | 'BAD_REQUEST'
  | 'BACKEND_UNREACHABLE' // the browser could not reach the sync backend at all
  | 'UNKNOWN';
export interface BankError { code: BankErrorCode; message: string; retryAfterSec?: number }

export interface BankAccountInfo {
  externalId: string; name: string; kind: 'current' | 'savings'; currency: string;
  /** Provider category id needed to read the transaction feed. */
  feedCategoryId: string | null;
  /** Includes pending items. */
  effectiveBalance: Pence; clearedBalance: Pence | null;
  /** Set for a savings space, which belongs to a parent account and has no feed of its own. */
  parentExternalId?: string;
}
export interface BankTxn {
  externalId: string; accountExternalId: string;
  /** Europe/London date key. */
  date: string; time: string;
  /** Signed pence, negative is money out. */
  amount: Pence; description: string; merchant?: string; reference?: string;
  status: 'pending' | 'settled' | 'void';
  /** The provider says this is movement between the customer's own pots, not income or spend. */
  isInternalTransfer: boolean;
  bankCategory?: string; source?: string;
}
export interface AccountsResponse { accounts: BankAccountInfo[]; fetchedAt: string; skipped: { externalId: string; reason: string }[] }
export interface TxnsResponse { transactions: BankTxn[]; fetchedAt: string }
