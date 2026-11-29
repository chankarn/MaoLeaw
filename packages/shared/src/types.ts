// File: packages/shared/src/types.ts
// Pure TypeScript types (no runtime). Mirror Prisma enums where applicable.

export type DrinkPreference = 'LIQUOR' | 'BEER';
export type DrinkChoice = 'LIQUOR' | 'BEER' | 'NONE';
export type EventStatus = 'ACTIVE' | 'INACTIVE';
export type BillStatus = 'DRAFT' | 'SENT' | 'CLOSED';
export type BillItemType = 'LIQUOR' | 'BEER' | 'MIXER' | 'SHARED' | 'CUSTOM';
export type PaymentStatus = 'PENDING' | 'CLAIMED' | 'PAID';
export type PushDeliveryStatus = 'PENDING' | 'SENT' | 'FAILED';
export type SlipCheck = 'AUTO_OK' | 'NEEDS_REVIEW';
export type PaymentType = 'PROMPTPAY' | 'BANK';
export type BankCode = 'BBL' | 'KBANK' | 'KTB' | 'SCB' | 'BAY' | 'TTB' | 'GSB' | 'BAAC' | 'GHB' | 'UOB' | 'CIMB' | 'LHB' | 'TISCO' | 'KKP';
export type AdminRole = 'ADMIN';
export type AuthRole = 'MEMBER' | AdminRole;

export interface MemberDto {
  id: string;
  lineUserId: string;
  displayName: string;
  pictureUrl: string | null;
  customName: string;
  preferredDrink: DrinkPreference;
  isRegistered: boolean;
}

export interface EventListItemDto {
  id: string;
  name: string;
  venue: string;
  eventDate: string;
  status: EventStatus;
  attendeeCount: number;
  hasSubmitted: boolean;
  hasBill: boolean;
}

export interface AttendeeDto {
  memberId: string;
  name: string;
  /** LINE display name, only when it differs from `name` (null for guests). */
  lineName: string | null;
  pictureUrl: string | null;
  drinkChoice: DrinkChoice;
  isMe: boolean;
}

export interface EventStatsDto {
  total: number;
  liquor: { count: number; percent: number };
  beer: { count: number; percent: number };
  none: { count: number; percent: number };
}

export interface EventDetailDto {
  event: {
    id: string;
    name: string;
    venue: string;
    eventDate: string;
    status: EventStatus;
    isPast: boolean;
    /** True only once the bill is visible to members (SENT or CLOSED). */
    hasBill: boolean;
    billClosed: boolean;
    /** Submissions are locked once the bill is SENT (and stay locked when CLOSED). */
    billLocked: boolean;
  };
  stats: EventStatsDto;
  attendees: AttendeeDto[];
  mySubmission: {
    id: string;
    nameSnapshot: string;
    drinkChoice: DrinkChoice;
    updatedAt: string;
  } | null;
}

export interface MyBillDto {
  bill: {
    id: string;
    name: string;
    status: BillStatus;
    totalAmount: number;
    serviceChargePercent: number;
    vatPercent: number;
  };
  myShare: {
    amount: number;
    sharedAmount: number;
    drinkAmount: number;
    mixerAmount: number;
    serviceAmount: number;
    vatAmount: number;
    paymentStatus: PaymentStatus;
    paidAt: string | null;
    claimedAt: string | null;
    claimNote: string | null;
    /** Result of the automatic slip check on the last claim (null = no slip yet). */
    slipCheck: SlipCheck | null;
    slipReviewReason: string | null;
  };
  /** Per-item breakdown of this member's share, grouped by display bucket. */
  lineItems: {
    name: string;
    bucket: 'shared' | 'drink' | 'mixer';
    amount: number;
    /** Bought outside the venue — no service charge / VAT. */
    chargesExempt: boolean;
  }[];
  payment:
    | {
        type: 'PROMPTPAY';
        amount: number;
        promptpay: { id: string };
        bank: null;
      }
    | {
        type: 'BANK';
        amount: number;
        promptpay: null;
        bank: { code: BankCode; accountNumber: string; accountName: string };
      };
}

export interface AuthTokenDto {
  token: string;
  expiresAt: string;
}

export interface LineAuthResponse extends AuthTokenDto {
  member: MemberDto;
}

export interface AdminAuthResponse extends AuthTokenDto {
  admin: { id: string; email: string; name: string };
}

export interface ProblemDetail {
  type: string;
  title: string;
  status: number;
  detail?: string;
  fields?: Record<string, string>;
}

/** Response of POST /events/:id/my-bill/claim (multipart, field `slip`). */
export interface ClaimResultDto {
  paymentStatus: PaymentStatus;
  slipCheck: SlipCheck;
  /** Thai, human-readable — set when slipCheck = NEEDS_REVIEW. */
  slipReviewReason: string | null;
}

/** GET /members/me/bills — what the member still owes across sent bills. */
export interface MyOutstandingDto {
  totalOutstanding: number;
  bills: {
    eventId: string | null;
    title: string;
    amount: number;
    /** CLAIMED = slip sent, waiting for admin review. */
    paymentStatus: 'PENDING' | 'CLAIMED';
  }[];
}
