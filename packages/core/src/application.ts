export type Status =
  | 'DISCOVERED' | 'MATCHED' | 'ELIGIBILITY_CHECK' | 'READY_FOR_APPROVAL' | 'APPROVED'
  | 'SUBMITTING' | 'SUBMITTED_UNVERIFIED' | 'SUBMITTED_VERIFIED' | 'SUBMISSION_UNCONFIRMED'
  | 'PAUSED_MISSING_FIELD' | 'AUTH_REQUIRED' | 'MANUAL_ACTION_REQUIRED' | 'FAILED'
  | 'EMPLOYER_RESPONSE' | 'INTERVIEW_INVITED' | 'REJECTED' | 'WITHDRAWN' | 'EXPIRED';

const NEXT: Record<Status, Status[]> = {
  DISCOVERED: ['MATCHED', 'EXPIRED'],
  MATCHED: ['ELIGIBILITY_CHECK', 'EXPIRED'],
  ELIGIBILITY_CHECK: ['READY_FOR_APPROVAL', 'PAUSED_MISSING_FIELD', 'EXPIRED'],
  READY_FOR_APPROVAL: ['APPROVED', 'WITHDRAWN', 'EXPIRED'],
  APPROVED: ['SUBMITTING', 'WITHDRAWN', 'EXPIRED'],
  SUBMITTING: ['SUBMITTED_UNVERIFIED', 'SUBMITTED_VERIFIED', 'SUBMISSION_UNCONFIRMED',
    'PAUSED_MISSING_FIELD', 'AUTH_REQUIRED', 'MANUAL_ACTION_REQUIRED', 'FAILED'],
  SUBMITTED_UNVERIFIED: ['SUBMITTED_VERIFIED', 'SUBMISSION_UNCONFIRMED'],
  // Never back to SUBMITTING: the employer may already have it.
  SUBMISSION_UNCONFIRMED: ['SUBMITTED_VERIFIED', 'MANUAL_ACTION_REQUIRED'],
  SUBMITTED_VERIFIED: ['EMPLOYER_RESPONSE', 'INTERVIEW_INVITED', 'REJECTED', 'WITHDRAWN'],
  PAUSED_MISSING_FIELD: ['READY_FOR_APPROVAL', 'WITHDRAWN', 'EXPIRED'],
  AUTH_REQUIRED: ['READY_FOR_APPROVAL', 'WITHDRAWN', 'EXPIRED'],
  MANUAL_ACTION_REQUIRED: ['SUBMITTED_UNVERIFIED', 'WITHDRAWN', 'EXPIRED'],
  FAILED: ['READY_FOR_APPROVAL', 'WITHDRAWN', 'EXPIRED'],
  EMPLOYER_RESPONSE: ['INTERVIEW_INVITED', 'REJECTED', 'WITHDRAWN'],
  INTERVIEW_INVITED: ['REJECTED', 'WITHDRAWN'],
  REJECTED: [], WITHDRAWN: [], EXPIRED: [],
};

export interface Evidence {
  type: 'confirmation_reference' | 'confirmation_page' | 'confirmation_email' | 'ats_record';
  location: string;
}
export interface Application {
  status: Status;
  packageHash: string; // hash of documents + answers to be sent
  approvedHash?: string;
  evidence: Evidence[];
}

export function transition(app: Application, to: Status): Application {
  if (!NEXT[app.status].includes(to)) throw new Error(`Illegal transition ${app.status} -> ${to}`);
  if (to === 'SUBMITTING' && app.approvedHash !== app.packageHash)
    throw new Error('Candidate has not approved this exact application');
  if (to === 'SUBMITTED_VERIFIED' && !app.evidence.some(e => e.location.trim()))
    throw new Error('Verification requires evidence');
  return {
    ...app,
    status: to,
    approvedHash: to === 'APPROVED' ? app.packageHash
      : to === 'READY_FOR_APPROVAL' ? undefined : app.approvedHash,
  };
}
