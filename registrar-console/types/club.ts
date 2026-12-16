export type AccountStatus = "unregistered" | "pending" | "approved" | "rejected";
export type ReviewStatus = "draft" | "pending" | "approved" | "declined" | "missing";
export type EventStatusOverride = "auto" | "cancelled";
export type ComputedEventStatus = "upcoming" | "ongoing" | "completed" | "cancelled";

export interface ClubApplication {
  appId: string;
  clubName: string;
  category: string;
  adviserFirstName: string;
  adviserMiddleName: string;
  adviserLastName: string;
  adviserExtName: string;
  adviserEmail: string;
  description: string;
  accreditationPhotos: string[];
  accreditationProof: string | null;
  submittedAt: string;
}

export interface ClubAccount {
  status: AccountStatus;
  officialClubId: string | null;
  approvedAt: string | null;
  rejectionReason: string | null;
  lastAppCode: string | null;
  lastApprovalCode: string | null;
  application: ClubApplication;
}

export interface Member {
  id: string;
  firstName: string;
  middleName: string;
  lastName: string;
  extName: string;
  email: string;
  program: string;
  year: string;
  role: string;
  joinedAt: string;
}

export interface Collaborator {
  clubId: string;
  clubName: string;
}

export interface EventReview {
  status: ReviewStatus;
  note?: string;
  submittedAt?: string;
  decidedAt?: string;
  resubmitted?: boolean;
}

export interface HistoricalIssue { id: string; category: string; status: string; description: string; resolution: string; reported_at: string; resolved_at: string; }
export interface HistoricalTransaction { id: string; kind: string; occurred_at: string; from_status: string; to_status: string; }

export interface ClubEvent {
  isSynthetic?: boolean;
  sourceDataset?: string;
  actualAttendance?: number;
  historyIssues?: HistoricalIssue[];
  historyTransactions?: HistoricalTransaction[];
  historyLogCount?: number;
  id: string;
  name: string;
  category: string;
  description: string;
  date: string;
  startTime: string;
  endTime: string;
  venue: string;
  targetParticipants: number | null;
  status: EventStatusOverride;
  photos: string[];
  collaborators: Collaborator[];
  externalPartners: string[];
  review?: EventReview;
}

export interface ClubBranding {
  title?: string;
  sub?: string;
}

export interface Club {
  passwordHash: string;
  account: ClubAccount;
  members: Member[];
  events: ClubEvent[];
  branding?: ClubBranding;
}

export interface Announcement {
  id: string;
  authorType: "club" | "admin";
  clubId: string | null;
  authorName: string;
  category: string;
  title: string;
  body: string;
  date: string;
  startTime: string;
  endTime: string;
  venue: string;
  pinned?: boolean;
  photos: string[];
  collaborators: Collaborator[];
  createdAt: string;
}

export interface SharedDb {
  clubs: Club[];
  standing: Record<string, string>;
  announcements?: Announcement[];
}

export type RouteId = "settings" | "overview" | "events" | "calendar" | "reports" | "profile";
