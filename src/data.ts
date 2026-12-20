export type HouseholdRole = "Owner" | "Admin" | "Member";

export type Member = {
  id: string;
  name: string;
  firstName?: string;
  middleName?: string;
  lastName?: string;
  email: string;
  role: HouseholdRole;
  initials: string;
  color: string;
};

export type Household = {
  id: string;
  name: string;
  address: string;
  inviteCode: string;
  role: HouseholdRole;
};

export type Announcement = {
  id: string;
  title: string;
  content: string;
  category: string;
  author: string;
  initials: string;
  date: string;
  pinned: boolean;
  authorId?: string;
  media?: AnnouncementMedia[];
};

export type AnnouncementMedia = {
  path: string;
  url: string;
  type: "image" | "video";
  mimeType: string;
  name: string;
  size: number;
  duration?: number;
};

export type PackageItem = {
  id: string;
  name: string;
  platform: string;
  courier: string;
  tracking: string;
  recipient: string;
  registeredBy: string;
  receivedBy?: string;
  receivedDate?: string;
  status: "Expected" | "Arrived" | "Received" | "Claimed";
  image: string;
  imagePath?: string;
  registeredById?: string;
};

export type Bill = {
  id: string;
  title: string;
  category: string;
  amount: number;
  due: string;
  responsible: string;
  status: "Upcoming" | "Paid" | "Overdue";
  note?: string;
  createdBy?: string;
};

export type Payment = {
  id: string;
  billId: string;
  billTitle: string;
  paidBy: string;
  amount: number;
  method: string;
  paidAt: string;
};

export type FoundItem = {
  id: string;
  title: string;
  description: string;
  type: "Lost" | "Found" | "Claimed" | "Resolved";
  category: string;
  location: string;
  reporter: string;
  date: string;
  image: string;
  imagePath?: string;
  reporterId?: string;
};

export type Alert = {
  id: string;
  type: string;
  message: string;
  reporter: string;
  date: string;
  status: "Active" | "Resolved";
  acknowledgements: string[];
  reporterId?: string;
  urgency?: "normal" | "emergency";
};

export type HouseRule = {
  id: string;
  title: string;
  detail: string;
  icon: string;
  pinned: boolean;
};

export type NotificationItem = {
  id: string;
  title: string;
  message: string;
  kind: string;
  date: string;
  read: boolean;
};

export type NotificationPreferences = {
  board: boolean;
  packages: boolean;
  bills: boolean;
  lostFound: boolean;
  helpies: boolean;
  routineSound: boolean;
  emergencySound: boolean;
};

export type CommentTarget = "announcement" | "lost_found";

export type HouseholdComment = {
  id: string;
  body: string;
  author: string;
  authorId: string;
  createdAt: string;
};

export type ContentReportReason =
  | "inappropriate_content"
  | "harassment_or_threats"
  | "false_or_misleading"
  | "financial_misinformation"
  | "other";

export type ContentReportStatus = "pending" | "verified" | "dismissed";
export type ModerationAction = "dismiss" | "remove_post" | "suspend" | "terminate";

export type ContentReport = {
  id: string;
  householdId: string;
  announcementId: string | null;
  reportedUserId: string | null;
  title: string;
  content: string;
  reason: ContentReportReason;
  details: string;
  status: ContentReportStatus;
  createdAt: string;
  moderatorNotes: string | null;
};

export const avatarColors = [
  "bg-[#DCE9DF]",
  "bg-[#F4E4D4]",
  "bg-[#E8E2F3]",
  "bg-[#F3E2E2]",
  "bg-[#E1EAF1]",
];

export function initialsFor(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

export function firstNameOnly(name: string | null | undefined) {
  const trimmed = name?.trim() || "";
  return trimmed === "Everyone" ? trimmed : trimmed.split(/\s+/)[0] || "";
}

export function formatDate(value: string | null | undefined) {
  if (!value) return "";
  const date = new Date(value.length === 10 ? `${value}T00:00:00` : value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-PH", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

// Whole days from today until a due date. Returns null for missing/invalid dates.
export function daysUntilDue(value: string | null | undefined) {
  if (!value) return null;
  const due = new Date(value.length === 10 ? `${value}T00:00:00` : value);
  if (Number.isNaN(due.getTime())) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  due.setHours(0, 0, 0, 0);
  return Math.round((due.getTime() - today.getTime()) / 86_400_000);
}

export const formatPeso = (amount: number) =>
  new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP",
    maximumFractionDigits: 0,
  }).format(amount);
