import { createContext, useCallback, useContext, useEffect, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import { Capacitor, type PluginListenerHandle } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";
import { PushNotifications } from "@capacitor/push-notifications";
import type { User } from "@supabase/supabase-js";
import { daysUntilDue, firstNameOnly, formatPeso, initialsFor, type Alert, type Announcement, type AnnouncementMedia, type Bill, type CommentTarget, type ContentReport, type ContentReportReason, type FoundItem, type Household, type HouseholdComment, type HouseRule, type Member, type ModerationAction, type NotificationItem, type NotificationPreferences, type PackageItem, type Payment } from "./data";
import { isSupabaseConfigured, supabase } from "./supabase";

type ToastInfo = { message: string; type: "success" | "error" | "info" } | null;
const webRedirectBase = () => import.meta.env.VITE_WEB_URL?.replace(/\/+$/, "")
  || (Capacitor.isNativePlatform() ? "https://dormies.tech" : window.location.origin);
type TableName = "announcements" | "packages" | "bills" | "lost_found_items" | "emergency_alerts";
type RecordItem = { id: string };
type DatabaseRow = Record<string, unknown> & { id: string; household_id: string };
type Encoder<T extends RecordItem> = (item: T, householdId: string, user: Member) => DatabaseRow;

type ProfileNames = { firstName: string; middleName: string; lastName: string };
type ProfileRow = { id: string; full_name: string; first_name: string; middle_name: string; last_name: string; email: string; avatar_color: string };
type HouseholdProfileRow = Pick<ProfileRow, "id" | "first_name" | "email" | "avatar_color">;
type HouseholdRow = { id: string; name: string; address: string };
type MembershipRow = { household_id: string; role: Member["role"] };
type AnnouncementRow = { id: string; title: string; content: string; category: string; pinned: boolean; author_id: string; created_at: string; media?: StoredAnnouncementMedia[] | null };
type StoredAnnouncementMedia = Omit<AnnouncementMedia, "url">;
type PackageRow = { id: string; name: string; platform: string; courier: string; tracking: string; recipient: string; registered_by: string; received_by: string | null; received_at: string | null; status: PackageItem["status"]; image_path: string | null };
type BillRow = { id: string; title: string; category: string; amount: number | string; due_date: string; responsible: string; status: Bill["status"]; note: string | null; created_by: string };
type FoundItemRow = { id: string; title: string; description: string; item_type: FoundItem["type"]; category: string; location: string; reporter_id: string; image_path: string | null; created_at: string };
type AlertRow = { id: string; emergency_type: string; message: string; status: Alert["status"]; reporter_id: string; created_at: string; urgency?: "normal" | "emergency" };
type RuleRow = { id: string; title: string; detail: string; icon: string; pinned: boolean };
type NotificationRow = { id: string; title: string; message: string; kind: string; read_at: string | null; created_at: string };
type NotificationPreferencesRow = { board: boolean; packages: boolean; bills: boolean; lost_found: boolean; helpies: boolean; routine_sound: boolean; emergency_sound: boolean };
type PaymentRow = { id: string; bill_id: string; paid_by: string; amount: number | string; payment_method: string; paid_at: string };
type MemberRow = { user_id: string; role: Member["role"] };
type AcknowledgementRow = { alert_id: string; user_id: string };
type ContentReportRow = {
  id: string;
  household_id: string;
  announcement_id: string | null;
  reported_user_id: string | null;
  post_title: string;
  post_content: string;
  reason: ContentReportReason;
  details: string;
  status: ContentReport["status"];
  created_at: string;
  moderator_notes: string | null;
};

type AppContextValue = {
  configured: boolean;
  loading: boolean;
  authenticated: boolean;
  isPlatformModerator: boolean;
  currentUser: Member;
  household: string;
  householdId: string | null;
  currentHousehold: Household | null;
  households: Household[];
  members: Member[];
  rules: HouseRule[];
  notifications: NotificationItem[];
  notificationPreferences: NotificationPreferences;
  payments: Payment[];
  announcements: Announcement[];
  setAnnouncements: Dispatch<SetStateAction<Announcement[]>>;
  packages: PackageItem[];
  setPackages: Dispatch<SetStateAction<PackageItem[]>>;
  bills: Bill[];
  setBills: Dispatch<SetStateAction<Bill[]>>;
  foundItems: FoundItem[];
  setFoundItems: Dispatch<SetStateAction<FoundItem[]>>;
  alerts: Alert[];
  setAlerts: Dispatch<SetStateAction<Alert[]>>;
  createHelpiesRequest: (type: string, message: string, urgency: "normal" | "emergency") => Promise<void>;
  toast: ToastInfo;
  notify: (message: string, type?: "success" | "error" | "info") => void;
  dark: boolean;
  setDark: Dispatch<SetStateAction<boolean>>;
  selectHousehold: (id: string) => Promise<void>;
  createHousehold: (name: string, address: string) => Promise<void>;
  deleteHousehold: () => Promise<void>;
  joinHousehold: (inviteCode: string) => Promise<void>;
  rotateInvite: () => Promise<string>;
  leaveHousehold: () => Promise<void>;
  updateProfile: (names: ProfileNames, email: string) => Promise<void>;
  createHouseRule: (title: string, detail: string) => Promise<void>;
  updateHouseRule: (rule: HouseRule) => Promise<void>;
  deleteHouseRule: (id: string) => Promise<void>;
  changeMemberRole: (memberId: string, role: Member["role"]) => Promise<void>;
  removeHouseholdMember: (memberId: string) => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (names: ProfileNames, email: string, password: string) => Promise<boolean>;
  resetPassword: (email: string) => Promise<void>;
  changePassword: (password: string) => Promise<void>;
  signOut: () => Promise<void>;
  uploadImage: (file: File) => Promise<{ path: string; url: string }>;
  uploadMedia: (file: File) => Promise<{ path: string; url: string }>;
  removeUploadedMedia: (paths: string[]) => Promise<void>;
  saveAnnouncement: (post: Announcement) => Promise<void>;
  setAnnouncementPinned: (id: string, pinned: boolean) => Promise<void>;
  deleteAnnouncement: (id: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  markNotificationRead: (id: string, read: boolean) => Promise<void>;
  updateNotificationPreferences: (changes: Partial<NotificationPreferences>) => Promise<void>;
  loadComments: (target: CommentTarget, targetId: string) => Promise<HouseholdComment[]>;
  addComment: (target: CommentTarget, targetId: string, body: string) => Promise<void>;
  reportAnnouncement: (post: Announcement, reason: ContentReportReason, details: string) => Promise<void>;
  getContentReports: () => Promise<ContentReport[]>;
  moderateContentReport: (reportId: string, action: ModerationAction, suspensionDays?: number) => Promise<void>;
  recordPayment: (billId: string, paidBy: string, method: string) => Promise<void>;
};

const AppContext = createContext<AppContextValue | null>(null);
const emptyUser: Member = { id: "", name: "", email: "", role: "Member", initials: "", color: "" };
const defaultNotificationPreferences: NotificationPreferences = {
  board: true, packages: true, bills: true, lostFound: true, helpies: true,
  routineSound: true, emergencySound: true,
};

function notificationPreferenceKey(kind: unknown): keyof Pick<NotificationPreferences, "board" | "packages" | "bills" | "lostFound" | "helpies"> | null {
  if (typeof kind !== "string") return null;
  if (kind === "announcement" || kind === "board") return "board";
  if (kind === "package" || kind === "packages") return "packages";
  if (kind === "bill" || kind === "bills") return "bills";
  if (kind === "lost_found" || kind === "lost-found") return "lostFound";
  if (kind === "helpies" || kind === "helpies_normal" || kind === "alert") return "helpies";
  return null;
}

function billReminderId(key: string) {
  let hash = 0;
  for (let index = 0; index < key.length; index += 1) hash = (hash * 31 + key.charCodeAt(index)) | 0;
  return Math.abs(hash % 2_000_000_000) + 1;
}

function getClient() {
  if (!supabase) throw new Error("Supabase is not configured. Add the project URL and publishable key to .env.local.");
  return supabase;
}

function messageOf(error: unknown) {
  if (error instanceof Error) return error.message;
  if (typeof error === "object" && error !== null && "message" in error && typeof error.message === "string") {
    return error.message;
  }
  return "The request could not be completed.";
}

function stringField(row: unknown, key: string) {
  if (typeof row !== "object" || row === null) return "";
  const value = (row as Record<string, unknown>)[key];
  return typeof value === "string" ? value : "";
}

async function syncRows<T extends RecordItem>(
  table: TableName,
  before: T[],
  after: T[],
  householdId: string,
  encode: Encoder<T>,
  user: Member,
) {
  const client = getClient();
  const nextIds = new Set(after.map((item) => item.id));
  const removedIds = before.filter((item) => !nextIds.has(item.id)).map((item) => item.id);

  if (removedIds.length) {
    const { error } = await client.from(table).delete().eq("household_id", householdId).in("id", removedIds);
    if (error) throw error;
  }

  for (const item of after) {
    const row = encode(item, householdId, user);
    const previous = before.find((oldItem) => oldItem.id === item.id);
    if (!previous) {
      const { error } = await client.from(table).insert(row);
      if (error) throw error;
    } else if (JSON.stringify(encode(previous, householdId, user)) !== JSON.stringify(row)) {
      const { error } = await client.from(table).update(row).eq("household_id", householdId).eq("id", item.id);
      if (error) throw error;
    }
  }
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [announcements, setAnnouncementsState] = useState<Announcement[]>([]);
  const [packages, setPackagesState] = useState<PackageItem[]>([]);
  const [bills, setBillsState] = useState<Bill[]>([]);
  const [foundItems, setFoundItemsState] = useState<FoundItem[]>([]);
  const [alerts, setAlertsState] = useState<Alert[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [rules, setRules] = useState<HouseRule[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [notificationPreferences, setNotificationPreferences] = useState<NotificationPreferences>(defaultNotificationPreferences);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [households, setHouseholds] = useState<Household[]>([]);
  const [currentHousehold, setCurrentHousehold] = useState<Household | null>(null);
  const [currentUser, setCurrentUser] = useState<Member>(emptyUser);
  const [authenticated, setAuthenticated] = useState(false);
  const [isPlatformModerator, setIsPlatformModerator] = useState(false);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<ToastInfo>(null);
  const [dark, setDark] = useState(false);
  const announcementsRef = useRef<Announcement[]>([]);
  const packagesRef = useRef<PackageItem[]>([]);
  const billsRef = useRef<Bill[]>([]);
  const foundItemsRef = useRef<FoundItem[]>([]);
  const alertsRef = useRef<Alert[]>([]);
  const householdRef = useRef<Household | null>(null);
  const userRef = useRef<Member>(emptyUser);
  const notificationPreferencesRef = useRef<NotificationPreferences>(defaultNotificationPreferences);
  const membersRef = useRef<Member[]>([]);
  const loadVersion = useRef(0);
  const pushTokenRef = useRef<string | null>(null);

  const notify = useCallback((message: string, type: "success" | "error" | "info" = "success") => {
    if (!message) {
      setToast(null);
      return;
    }
    setToast({ message, type });
    window.setTimeout(() => setToast(null), 4200);
  }, []);

  useEffect(() => {
    notificationPreferencesRef.current = defaultNotificationPreferences;
    setNotificationPreferences(defaultNotificationPreferences);
  }, [currentUser.id]);

  useEffect(() => {
    const client = supabase;
    if (!client || !authenticated || !currentUser.id || Capacitor.getPlatform() !== "android") return;

    let active = true;
    const listenerHandles: PluginListenerHandle[] = [];
    const dispatchNotificationRoute = (route: unknown) => {
      if (typeof route === "string" && route.startsWith("/app/")) {
        window.dispatchEvent(new CustomEvent("dormies:notification-route", { detail: route }));
      }
    };
    const addListener = async (register: () => Promise<PluginListenerHandle>) => {
      const handle = await register();
      if (active) listenerHandles.push(handle);
      else await handle.remove();
    };

    void (async () => {
      const localPermission = await LocalNotifications.checkPermissions();
      const displayPermission = localPermission.display === "granted"
        ? localPermission
        : await LocalNotifications.requestPermissions();
      if (!active) return;
      if (displayPermission.display !== "granted") {
        notify("Notifications are disabled. Allow Dormies notifications in Android settings to receive household updates.", "info");
        return;
      }

      const permission = await PushNotifications.checkPermissions();
      const pushPermission = permission.receive === "granted" ? permission : await PushNotifications.requestPermissions();
      if (!active) return;
      if (pushPermission.receive !== "granted") {
        notify("Notifications are disabled. Allow Dormies notifications in Android settings to receive household updates.", "info");
        return;
      }

      await PushNotifications.createChannel({
        id: "household_updates", name: "Household updates",
        description: "Routine Board, Lost & Found, and household notifications",
        importance: 3, vibration: true,
      });
      await PushNotifications.createChannel({
        id: "household_updates_silent", name: "Household updates (silent)",
        description: "Routine household notifications without sound",
        importance: 3, sound: "", vibration: true,
      });
      await PushNotifications.createChannel({
        id: "helpies_emergency", name: "Helpies emergency alerts",
        description: "High-priority emergency requests with the distinct Dormies alert sound",
        importance: 5, sound: "helpies_emergency.wav", vibration: true,
      });
      await PushNotifications.createChannel({
        id: "helpies_emergency_silent", name: "Helpies emergency alerts (silent)",
        description: "High-priority emergency requests without sound",
        importance: 5, sound: "", vibration: true,
      });

      await addListener(() => PushNotifications.addListener("registration", ({ value }) => {
        if (!active) return;
        void (async () => {
          const { error } = await client.from("device_push_tokens").upsert({
            token: value,
            user_id: currentUser.id,
            platform: "android",
            updated_at: new Date().toISOString(),
          }, { onConflict: "token" });
          if (error) {
            if (active) notify(`Could not register this device for notifications. ${messageOf(error)}`, "error");
            return;
          }
          pushTokenRef.current = value;
        })().catch((error: unknown) => {
          if (active) notify(`Could not register this device for notifications. ${messageOf(error)}`, "error");
        });
      }));
      await addListener(() => PushNotifications.addListener("registrationError", ({ error }) => {
        if (active) notify(`Could not connect to Firebase notifications. ${error}`, "error");
      }));
      await addListener(() => PushNotifications.addListener("pushNotificationReceived", (notification) => {
        if (!active) return;
        const kind = notification.data?.kind;
        const preferenceKey = notificationPreferenceKey(kind);
        if (preferenceKey && !notificationPreferencesRef.current[preferenceKey]) return;
        const urgent = kind === "helpies";
        const soundEnabled = urgent ? notificationPreferencesRef.current.emergencySound : notificationPreferencesRef.current.routineSound;
        const title = notification.title || (urgent ? "Helpies emergency alert" : "Dormies update");
        const body = notification.body || "Open Dormies to view the latest household update.";
        void LocalNotifications.schedule({
          notifications: [{
            id: Math.max(1, Date.now() % 2147483647),
            title,
            body,
            channelId: urgent
              ? soundEnabled ? "helpies_emergency" : "helpies_emergency_silent"
              : soundEnabled ? "household_updates" : "household_updates_silent",
            extra: { route: notification.data?.route },
          }],
        }).catch((error: unknown) => {
          if (active) notify(`Could not display the notification. ${messageOf(error)}`, "error");
        });
      }));
      await addListener(() => LocalNotifications.addListener("localNotificationActionPerformed", ({ notification }) => {
        dispatchNotificationRoute(notification.extra?.route);
      }));
      await addListener(() => PushNotifications.addListener("pushNotificationActionPerformed", ({ notification }) => {
        dispatchNotificationRoute(notification.data?.route);
      }));
      if (active) await PushNotifications.register();
    })().catch((error: unknown) => {
      if (active) notify(`Could not enable push notifications. ${messageOf(error)}`, "error");
    });

    return () => {
      active = false;
      for (const handle of listenerHandles) void handle.remove();
    };
  }, [authenticated, currentUser.id, notify]);

  // Local safety net for DueBuddy reminders: even if the Supabase push job is
  // not configured, an open app still reminds the signed-in housemate once a
  // bill enters its 3-day window. Server-side records handle all other users.
  useEffect(() => {
    if (!authenticated || !currentUser.id || !currentHousehold?.id) return;
    const storageKey = `dormies-bill-reminders-${currentUser.id}`;
    const soundStorageKey = `${storageKey}-sound`;
    const currentSoundSetting = notificationPreferences.routineSound ? "on" : "off";
    let scheduled: Record<string, number> = {};
    try {
      scheduled = JSON.parse(window.localStorage.getItem(storageKey) || "{}") as Record<string, number>;
    } catch {
      scheduled = {};
    }

    const desired = new Map<string, { at: Date; days: number; title: string; body: string }>();
    for (const bill of notificationPreferences.bills ? bills : []) {
      const days = daysUntilDue(bill.due);
      if (bill.status !== "Upcoming" || days === null || days < 0 || days > 3) continue;
      const dueDate = new Date(`${bill.due}T00:00:00`);
      const reminderAt = new Date(dueDate);
      reminderAt.setDate(reminderAt.getDate() - 3);
      reminderAt.setHours(8, 0, 0, 0);
      const at = reminderAt.getTime() > Date.now() ? reminderAt : new Date(Date.now() + 10_000);
      desired.set(`${bill.id}:${bill.due}`, {
        at,
        days,
        title: days === 0 ? "Bill due today" : days === 1 ? "Bill due tomorrow" : `Bill due in ${days} days`,
        body: `${bill.title} · ${formatPeso(bill.amount)}. Open DueBuddy to review it.`,
      });
    }

    const soundChanged = window.localStorage.getItem(soundStorageKey) !== null
      && window.localStorage.getItem(soundStorageKey) !== currentSoundSetting;
    const staleKeys = Object.keys(scheduled).filter((key) => soundChanged || !desired.has(key));
    const cancelStale = staleKeys.length
      ? LocalNotifications.cancel({ notifications: staleKeys.map((key) => ({ id: scheduled[key] })) }).catch(() => undefined)
      : Promise.resolve();
    if (staleKeys.length) {
      for (const key of staleKeys) delete scheduled[key];
    }

    const pending = [...desired.entries()].filter(([key]) => !scheduled[key]);
    if (!pending.length) {
      window.localStorage.setItem(soundStorageKey, currentSoundSetting);
      window.localStorage.setItem(storageKey, JSON.stringify(scheduled));
      return;
    }

    void (async () => {
      try {
        const permission = await LocalNotifications.checkPermissions();
        if (permission.display !== "granted") return;
        await cancelStale;
        await LocalNotifications.schedule({
          notifications: pending.map(([key, reminder]) => {
            const id = billReminderId(key);
            scheduled[key] = id;
            return {
              id,
              title: reminder.title,
              body: reminder.body,
              schedule: { at: reminder.at },
              channelId: notificationPreferences.routineSound ? "household_updates" : "household_updates_silent",
              sound: notificationPreferences.routineSound ? "default" : undefined,
              extra: { route: "/app/bills" },
            };
          }),
        });
        window.localStorage.setItem(storageKey, JSON.stringify(scheduled));
        window.localStorage.setItem(soundStorageKey, currentSoundSetting);
      } catch {
        // Local notifications are a fallback; server push is the primary path.
      }
    })();
  }, [authenticated, bills, currentHousehold?.id, currentUser.id, notificationPreferences.bills, notificationPreferences.routineSound]);

  const setCollection = useCallback(<T extends RecordItem>(
    kind: TableName,
    previousRef: { current: T[] },
    stateSetter: Dispatch<SetStateAction<T[]>>,
    action: SetStateAction<T[]>,
    encode: Encoder<T>,
  ) => {
    const previous = previousRef.current;
    const next = typeof action === "function" ? action(previous) : action;
    previousRef.current = next;
    stateSetter(next);
    const activeHousehold = householdRef.current;
    const activeUser = userRef.current;
    if (!activeHousehold || !activeUser.id) return;

    void (async () => {
      try {
        await syncRows(kind, previous, next, activeHousehold.id, encode, activeUser);
      } catch (error) {
        notify(messageOf(error), "error");
        const reloadId = householdRef.current?.id;
        if (reloadId) void loadHouseholdData(reloadId).catch((loadError: unknown) => notify(messageOf(loadError), "error"));
      }
    })();
  }, [notify]);

  const loadHouseholdData = useCallback(async (householdId: string) => {
    const client = getClient();
    const activeUserId = userRef.current.id;
    const [memberResult, announcementResult, packageResult, billResult, foundResult, alertResult, ruleResult, notificationResult, paymentResult, preferenceResult] = await Promise.all([
      client.from("household_members").select("user_id, role").eq("household_id", householdId),
      client.from("announcements").select("*").eq("household_id", householdId).order("created_at", { ascending: false }),
      client.from("packages").select("*").eq("household_id", householdId).order("created_at", { ascending: false }),
      client.from("bills").select("*").eq("household_id", householdId).order("due_date", { ascending: true }),
      client.from("lost_found_items").select("*").eq("household_id", householdId).order("created_at", { ascending: false }),
      client.from("emergency_alerts").select("*").eq("household_id", householdId).order("created_at", { ascending: false }),
      client.from("house_rules").select("*").eq("household_id", householdId).order("created_at", { ascending: true }),
      client.from("notifications").select("*").order("created_at", { ascending: false }),
      client.from("bill_payments").select("*").eq("household_id", householdId).order("paid_at", { ascending: false }),
      activeUserId
        ? client.from("notification_preferences").select("board, packages, bills, lost_found, helpies, routine_sound, emergency_sound").eq("user_id", activeUserId).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
    ]);
    for (const result of [memberResult, announcementResult, packageResult, billResult, foundResult, alertResult, ruleResult, notificationResult, paymentResult, preferenceResult]) {
      if (result.error) throw result.error;
    }

    const memberRows = (memberResult.data || []) as MemberRow[];
    const memberIds = memberRows.map((row) => row.user_id);
    const profileResult = memberIds.length
      ? await client.from("profiles").select("id, first_name, email, avatar_color").in("id", memberIds)
      : { data: [], error: null };
    if (profileResult.error) throw profileResult.error;
    const profileRows = (profileResult.data || []) as HouseholdProfileRow[];
    const profileById = new Map(profileRows.map((profile) => [profile.id, profile]));
    const memberList = memberRows.flatMap((row) => {
      const profile = profileById.get(row.user_id);
      if (!profile) return [];
      const firstName = profile.first_name || "Housemate";
      return [{
        id: profile.id,
        name: firstName,
        firstName,
        email: profile.email,
        role: row.role,
        initials: initialsFor(firstName),
        color: profile.avatar_color || "bg-[#DCE9DF]",
      }];
    });
    membersRef.current = memberList;
    setMembers(memberList);

    const announcementRows = (announcementResult.data || []) as AnnouncementRow[];
    const packageRows = (packageResult.data || []) as PackageRow[];
    const billRows = (billResult.data || []) as BillRow[];
    const foundRows = (foundResult.data || []) as FoundItemRow[];
    const alertRows = (alertResult.data || []) as AlertRow[];
    const imagePaths = [
      ...packageRows.map((row) => row.image_path),
      ...foundRows.map((row) => row.image_path),
      ...announcementRows.flatMap((row) => (row.media || []).map((media) => media.path)),
    ].filter((path): path is string => Boolean(path));
    const signedImageUrls = new Map<string, string>();
    if (imagePaths.length) {
      const signedResult = await client.storage.from("household-media").createSignedUrls(imagePaths, 3600);
      if (signedResult.error) throw signedResult.error;
      for (const signed of signedResult.data) {
        if (signed.path && signed.signedUrl) signedImageUrls.set(signed.path, signed.signedUrl);
      }
    }
    const alertIds = alertRows.map((row) => row.id);
    const acknowledgementsResult = alertIds.length
      ? await client.from("emergency_acknowledgements").select("alert_id, user_id").in("alert_id", alertIds)
      : { data: [], error: null };
    if (acknowledgementsResult.error) throw acknowledgementsResult.error;
    const acknowledgementRows = (acknowledgementsResult.data || []) as AcknowledgementRow[];
    const namesByAlert = new Map<string, string[]>();
    for (const acknowledgement of acknowledgementRows) {
      const name = profileById.get(acknowledgement.user_id)?.first_name;
      if (!name) continue;
      namesByAlert.set(acknowledgement.alert_id, [...(namesByAlert.get(acknowledgement.alert_id) || []), name]);
    }

    const nextAnnouncements: Announcement[] = announcementRows.map((row) => {
      const author = profileById.get(row.author_id);
      return {
        id: row.id, title: row.title, content: row.content, category: row.category,
        author: author?.first_name || "", initials: initialsFor(author?.first_name || ""),
        date: row.created_at, pinned: row.pinned, authorId: row.author_id,
        media: (row.media || []).map((media) => ({ ...media, url: signedImageUrls.get(media.path) || "" })),
      };
    });
    const nextPackages: PackageItem[] = packageRows.map((row) => ({
      id: row.id, name: row.name, platform: row.platform, courier: row.courier, tracking: row.tracking,
      recipient: firstNameOnly(row.recipient), registeredBy: profileById.get(row.registered_by)?.first_name || "",
      receivedBy: row.received_by ? firstNameOnly(row.received_by) : undefined, receivedDate: row.received_at || undefined,
      status: row.status, image: row.image_path ? signedImageUrls.get(row.image_path) || "" : "", imagePath: row.image_path || undefined, registeredById: row.registered_by,
    }));
    const nextBills: Bill[] = billRows.map((row) => ({
      id: row.id, title: row.title, category: row.category, amount: Number(row.amount), due: row.due_date,
      responsible: firstNameOnly(row.responsible), status: row.status, note: row.note || undefined, createdBy: row.created_by,
    }));
    const nextFoundItems: FoundItem[] = foundRows.map((row) => ({
      id: row.id, title: row.title, description: row.description, type: row.item_type, category: row.category,
      location: row.location, reporter: profileById.get(row.reporter_id)?.first_name || "", date: row.created_at,
      image: row.image_path ? signedImageUrls.get(row.image_path) || "" : "", imagePath: row.image_path || undefined, reporterId: row.reporter_id,
    }));
    const nextAlerts: Alert[] = alertRows.map((row) => ({
      id: row.id, type: row.emergency_type, message: row.message, status: row.status, urgency: row.urgency === "normal" ? "normal" : "emergency",
      reporter: profileById.get(row.reporter_id)?.first_name || "", date: row.created_at,
      acknowledgements: namesByAlert.get(row.id) || [], reporterId: row.reporter_id,
    }));
    const nextRules = ((ruleResult.data || []) as RuleRow[]).map((row) => ({ id: row.id, title: row.title, detail: row.detail, icon: row.icon, pinned: row.pinned }));
    const nextNotifications = ((notificationResult.data || []) as NotificationRow[]).map((row) => ({
      id: row.id, title: row.title, message: row.message, kind: row.kind, date: row.created_at, read: Boolean(row.read_at),
    }));
    const preferenceRow = preferenceResult.data as NotificationPreferencesRow | null;
    const nextPreferences: NotificationPreferences = preferenceRow ? {
      board: preferenceRow.board,
      packages: preferenceRow.packages,
      bills: preferenceRow.bills,
      lostFound: preferenceRow.lost_found,
      helpies: preferenceRow.helpies,
      routineSound: preferenceRow.routine_sound,
      emergencySound: preferenceRow.emergency_sound,
    } : defaultNotificationPreferences;
    const billTitleById = new Map(nextBills.map((bill) => [bill.id, bill.title]));
    const nextPayments = ((paymentResult.data || []) as PaymentRow[]).map((row) => ({
      id: row.id, billId: row.bill_id, billTitle: billTitleById.get(row.bill_id) || "Household bill",
      paidBy: firstNameOnly(row.paid_by), amount: Number(row.amount), method: row.payment_method, paidAt: row.paid_at,
    }));

    announcementsRef.current = nextAnnouncements;
    packagesRef.current = nextPackages;
    billsRef.current = nextBills;
    foundItemsRef.current = nextFoundItems;
    alertsRef.current = nextAlerts;
    setAnnouncementsState(nextAnnouncements);
    setPackagesState(nextPackages);
    setBillsState(nextBills);
    setFoundItemsState(nextFoundItems);
    setAlertsState(nextAlerts);
    setRules(nextRules);
    setNotifications(nextNotifications);
    notificationPreferencesRef.current = nextPreferences;
    setNotificationPreferences(nextPreferences);
    setPayments(nextPayments);
  }, []);

  useEffect(() => {
    const client = supabase;
    const householdId = currentHousehold?.id;
    if (!client || !authenticated || !currentUser.id || !householdId) return;

    let active = true;
    let refreshTimer: number | undefined;
    let connectionErrorShown = false;
    const scheduleRefresh = () => {
      if (refreshTimer !== undefined) window.clearTimeout(refreshTimer);
      refreshTimer = window.setTimeout(() => {
        refreshTimer = undefined;
        if (!active || householdRef.current?.id !== householdId) return;
        void loadHouseholdData(householdId).catch((error: unknown) => notify(messageOf(error), "error"));
      }, 120);
    };
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") scheduleRefresh();
    };
    const channel = client.channel(`dormies:${householdId}:${currentUser.id}`);

    for (const table of [
      "announcements",
      "packages",
      "bills",
      "lost_found_items",
      "emergency_alerts",
      "house_rules",
      "bill_payments",
      "household_members",
    ] as const) {
      channel.on("postgres_changes", {
        event: "*",
        schema: "public",
        table,
        filter: `household_id=eq.${householdId}`,
      }, (payload) => {
        if (!active) return;
        if (table === "announcements" && payload.eventType === "INSERT" && stringField(payload.new, "author_id") !== currentUser.id) {
          notify("A housemate posted a new Board update.", "info");
        }
        if (table === "emergency_alerts" && payload.eventType === "INSERT" && stringField(payload.new, "reporter_id") !== currentUser.id) {
          notify("Urgent: a housemate sent a Helpies alert.", "error");
        }
        scheduleRefresh();
      });
    }

    channel.on("postgres_changes", {
      event: "*",
      schema: "public",
      table: "emergency_acknowledgements",
    }, () => {
      if (active) scheduleRefresh();
    });

    channel.on("postgres_changes", {
      event: "*",
      schema: "public",
      table: "notifications",
      filter: `user_id=eq.${currentUser.id}`,
    }, (payload) => {
      if (!active) return;
      if (payload.eventType === "INSERT") {
        notify(stringField(payload.new, "title") || "You have a new household notification.", "info");
      }
      scheduleRefresh();
    });

    channel.subscribe((status, error) => {
      if (!active) return;
      if (status === "SUBSCRIBED") {
        connectionErrorShown = false;
        return;
      }
      if ((status === "CHANNEL_ERROR" || status === "TIMED_OUT") && !connectionErrorShown) {
        connectionErrorShown = true;
        notify(`Real-time updates are temporarily unavailable. ${error?.message || "The app will reconnect automatically."}`, "error");
      }
    });

    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", refreshWhenVisible);
      if (refreshTimer !== undefined) window.clearTimeout(refreshTimer);
      void client.removeChannel(channel);
    };
  }, [authenticated, currentHousehold?.id, currentUser.id, loadHouseholdData, notify]);

  const clearAccount = useCallback(() => {
    setAuthenticated(false);
    setIsPlatformModerator(false);
    setCurrentUser(emptyUser);
    setHouseholds([]);
    setCurrentHousehold(null);
    householdRef.current = null;
    userRef.current = emptyUser;
    membersRef.current = [];
    announcementsRef.current = [];
    packagesRef.current = [];
    billsRef.current = [];
    foundItemsRef.current = [];
    alertsRef.current = [];
    setMembers([]);
    setRules([]);
    setNotifications([]);
    setPayments([]);
    setAnnouncementsState([]);
    setPackagesState([]);
    setBillsState([]);
    setFoundItemsState([]);
    setAlertsState([]);
  }, []);

  useEffect(() => {
    const client = supabase;
    if (!client || !authenticated || !currentUser.id) {
      setIsPlatformModerator(false);
      return;
    }
    let active = true;
    void (async () => {
      try {
        const { data, error } = await client.from("platform_moderators").select("user_id").eq("user_id", currentUser.id).maybeSingle();
        if (error) throw error;
        if (active) setIsPlatformModerator(Boolean(data));
      } catch (error) {
        if (!active) return;
        setIsPlatformModerator(false);
        notify(`Could not verify moderation access. ${messageOf(error)}`, "error");
      }
    })();
    return () => { active = false; };
  }, [authenticated, currentUser.id, notify]);

  useEffect(() => {
    const client = supabase;
    if (!client || !authenticated || !currentUser.id) return;
    let active = true;
    const activityKey = `dormies-last-active-${currentUser.id}`;
    const touchActivity = async () => {
      if (!active || document.visibilityState !== "visible") return;
      const today = new Date().toISOString().slice(0, 10);
      if (window.localStorage.getItem(activityKey) === today) return;
      const { error } = await client.rpc("touch_account_activity");
      if (error) {
        notify(`Could not update account activity. ${messageOf(error)}`, "error");
        return;
      }
      window.localStorage.setItem(activityKey, today);
    };
    void touchActivity();
    document.addEventListener("visibilitychange", touchActivity);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", touchActivity);
    };
  }, [authenticated, currentUser.id, notify]);

  const hydrateUser = useCallback(async (authUser: User) => {
    const version = ++loadVersion.current;
    setLoading(true);
    const client = getClient();
    const profileResult = await client.from("profiles").select("id, full_name, first_name, middle_name, last_name, email, avatar_color").eq("id", authUser.id).maybeSingle();
    if (profileResult.error) throw profileResult.error;
    const profile = profileResult.data as ProfileRow | null;
    const fullName = profile?.full_name || String(authUser.user_metadata.full_name || "");
    const firstName = profile?.first_name || String(authUser.user_metadata.first_name || fullName.trim().split(/\s+/)[0] || "");
    const middleName = profile?.middle_name || String(authUser.user_metadata.middle_name || "");
    const lastName = profile?.last_name || String(authUser.user_metadata.last_name || "");
    const activeUser: Member = {
      id: authUser.id,
      name: firstName,
      firstName,
      middleName,
      lastName,
      email: profile?.email || authUser.email || "",
      role: "Member",
      initials: initialsFor(firstName),
      color: profile?.avatar_color || "bg-[#DCE9DF]",
    };
    userRef.current = activeUser;
    setCurrentUser(activeUser);
    setAuthenticated(true);

    const membershipResult = await client.from("household_members").select("household_id, role").eq("user_id", authUser.id);
    if (membershipResult.error) throw membershipResult.error;
    const membershipRows = (membershipResult.data || []) as MembershipRow[];
    const householdIds = membershipRows.map((row) => row.household_id);
    const householdResult = householdIds.length
      ? await client.from("households").select("id, name, address").in("id", householdIds)
      : { data: [], error: null };
    if (householdResult.error) throw householdResult.error;
    const householdRows = (householdResult.data || []) as HouseholdRow[];
    const roleByHousehold = new Map(membershipRows.map((row) => [row.household_id, row.role]));
    const inviteResult = householdIds.length && membershipRows.some((row) => row.role === "Owner" || row.role === "Admin")
      ? await client.from("household_invites").select("household_id, invite_code").in("household_id", householdIds)
      : { data: [], error: null };
    if (inviteResult.error) throw inviteResult.error;
    const inviteByHousehold = new Map((inviteResult.data || []).map((row: { household_id: string; invite_code: string }) => [row.household_id, row.invite_code]));
    const householdList: Household[] = householdRows.map((row) => ({
      id: row.id, name: row.name, address: row.address, inviteCode: inviteByHousehold.get(row.id) || "",
      role: roleByHousehold.get(row.id) || "Member",
    }));
    const storageKey = `dormies-household-${authUser.id}`;
    const preferredId = window.localStorage.getItem(storageKey);
    const selected = householdList.find((row) => row.id === preferredId) || householdList[0] || null;
    if (version !== loadVersion.current) return;
    setHouseholds(householdList);
    setCurrentHousehold(selected);
    householdRef.current = selected;
    const role = selected?.role || "Member";
    const userWithRole = { ...activeUser, role };
    userRef.current = userWithRole;
    setCurrentUser(userWithRole);
    if (selected) {
      window.localStorage.setItem(storageKey, selected.id);
      await loadHouseholdData(selected.id);
    } else {
      announcementsRef.current = [];
      packagesRef.current = [];
      billsRef.current = [];
      foundItemsRef.current = [];
      alertsRef.current = [];
      setAnnouncementsState([]);
      setPackagesState([]);
      setBillsState([]);
      setFoundItemsState([]);
      setAlertsState([]);
      setMembers([]);
      setRules([]);
      setNotifications([]);
      setPayments([]);
    }
    if (version === loadVersion.current) setLoading(false);
  }, [loadHouseholdData]);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
  }, [dark]);

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }

    let active = true;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "INITIAL_SESSION") return;
      window.setTimeout(() => {
        if (!active) return;
        if (session?.user) {
          void hydrateUser(session.user).catch((error: unknown) => {
            notify(messageOf(error), "error");
            setLoading(false);
          });
        } else {
          clearAccount();
          setLoading(false);
        }
      }, 0);
    });
    void supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      if (error) {
        notify(error.message, "error");
        setLoading(false);
        return;
      }
      if (data.session?.user) {
        void hydrateUser(data.session.user).catch((loadError: unknown) => {
          notify(messageOf(loadError), "error");
          setLoading(false);
        });
      } else {
        clearAccount();
        setLoading(false);
      }
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [clearAccount, hydrateUser, notify]);

  const selectHousehold = useCallback(async (id: string) => {
    const selected = households.find((item) => item.id === id);
    if (!selected) throw new Error("That household is not available on this account.");
    setLoading(true);
    householdRef.current = selected;
    setCurrentHousehold(selected);
    window.localStorage.setItem(`dormies-household-${currentUser.id}`, id);
    const role = selected.role;
    const nextUser = { ...currentUser, role };
    userRef.current = nextUser;
    setCurrentUser(nextUser);
    try {
      await loadHouseholdData(id);
    } finally {
      setLoading(false);
    }
  }, [currentUser, households, loadHouseholdData]);

  const createHousehold = useCallback(async (name: string, address: string) => {
    if (households.length >= 2) throw new Error("You can belong to up to two households. Leave one before creating another.");
    const client = getClient();
    const { data, error } = await client.rpc("create_household", { p_name: name, p_address: address });
    if (error) throw error;
    if (!data) throw new Error("The household was not created.");
    window.localStorage.setItem(`dormies-household-${currentUser.id}`, data);
    const { data: userResult, error: userError } = await client.auth.getUser();
    if (userError) throw userError;
    if (!userResult.user) throw new Error("Your session expired. Sign in again.");
    await hydrateUser(userResult.user);
  }, [currentUser.id, households.length, hydrateUser]);

  const deleteHousehold = useCallback(async () => {
    if (!currentHousehold) throw new Error("Select a household first.");
    if (currentUser.role !== "Owner") throw new Error("Only the household Owner can delete it.");

    const client = getClient();
    const storage = client.storage.from("household-media");
    const mediaPaths: string[] = [];
    const collectMediaPaths = async (prefix: string) => {
      let offset = 0;
      while (true) {
        const { data, error } = await storage.list(prefix, { limit: 100, offset });
        if (error) throw new Error(`Could not check the household's uploaded photos. ${messageOf(error)}`);
        const entries = data || [];
        for (const entry of entries) {
          const path = `${prefix}/${entry.name}`;
          if (entry.id === null) await collectMediaPaths(path);
          else mediaPaths.push(path);
        }
        if (entries.length < 100) break;
        offset += 100;
      }
    };
    await collectMediaPaths(currentHousehold.id);
    for (let offset = 0; offset < mediaPaths.length; offset += 100) {
      const { error } = await storage.remove(mediaPaths.slice(offset, offset + 100));
      if (error) throw new Error(`Could not remove all household photos. The household was not deleted; try again. ${messageOf(error)}`);
    }

    const { error } = await client.rpc("delete_household", { p_household_id: currentHousehold.id });
    if (error) throw new Error(`The household could not be deleted. Some uploaded photos may already have been removed. ${messageOf(error)}`);

    const remaining = households.filter((item) => item.id !== currentHousehold.id);
    setHouseholds(remaining);
    window.localStorage.removeItem(`dormies-household-${currentUser.id}`);
    const next = remaining[0] || null;
    householdRef.current = next;
    setCurrentHousehold(next);
    if (next) {
      window.localStorage.setItem(`dormies-household-${currentUser.id}`, next.id);
      await loadHouseholdData(next.id);
    } else {
      const { data, error: userError } = await client.auth.getUser();
      if (userError) throw userError;
      if (!data.user) throw new Error("Your session expired. Sign in again.");
      await hydrateUser(data.user);
    }
  }, [currentHousehold, currentUser.id, currentUser.role, households, hydrateUser, loadHouseholdData]);

  const joinHousehold = useCallback(async (inviteCode: string) => {
    if (households.length >= 2) throw new Error("You can belong to up to two households. Leave one before joining another.");
    const client = getClient();
    const { data, error } = await client.rpc("join_household", { p_invite_code: inviteCode });
    if (error) throw error;
    if (!data) throw new Error("The invitation code could not be joined.");
    window.localStorage.setItem(`dormies-household-${currentUser.id}`, data);
    const { data: userResult, error: userError } = await client.auth.getUser();
    if (userError) throw userError;
    if (!userResult.user) throw new Error("Your session expired. Sign in again.");
    await hydrateUser(userResult.user);
  }, [currentUser.id, households.length, hydrateUser]);

  const rotateInvite = useCallback(async () => {
    if (!currentHousehold) throw new Error("Create or join a household first.");
    const { data, error } = await getClient().rpc("rotate_household_invite", { p_household_id: currentHousehold.id });
    if (error) throw error;
    if (!data) throw new Error("The invitation code was not updated.");
    const next = { ...currentHousehold, inviteCode: data };
    setCurrentHousehold(next);
    householdRef.current = next;
    setHouseholds((old) => old.map((item) => item.id === next.id ? next : item));
    return data;
  }, [currentHousehold]);

  const leaveHousehold = useCallback(async () => {
    if (!currentHousehold || !currentUser.id) return;
    const { error } = await getClient().rpc("leave_household", { p_household_id: currentHousehold.id });
    if (error) throw error;
    const remaining = households.filter((item) => item.id !== currentHousehold.id);
    setHouseholds(remaining);
    const next = remaining[0] || null;
    householdRef.current = next;
    setCurrentHousehold(next);
    if (next) {
      window.localStorage.setItem(`dormies-household-${currentUser.id}`, next.id);
      await loadHouseholdData(next.id);
    } else {
      const { data, error: userError } = await getClient().auth.getUser();
      if (userError) throw userError;
      if (!data.user) throw new Error("Your session expired. Sign in again.");
      await hydrateUser(data.user);
    }
  }, [currentHousehold, currentUser.id, households, hydrateUser, loadHouseholdData]);

  const createHouseRule = useCallback(async (title: string, detail: string) => {
    if (!currentHousehold) throw new Error("Select a household first.");
    if (currentUser.role !== "Owner") throw new Error("Only the household Owner can add house rules.");
    const { data, error } = await getClient().from("house_rules")
      .insert({ household_id: currentHousehold.id, title: title.trim(), detail: detail.trim(), icon: "sparkles", pinned: false, created_by: currentUser.id })
      .select("id, title, detail, icon, pinned")
      .single();
    if (error) throw error;
    if (!data) throw new Error("The house rule could not be created.");
    setRules((old) => [...old, data]);
  }, [currentHousehold, currentUser.id, currentUser.role]);

  const updateHouseRule = useCallback(async (rule: HouseRule) => {
    if (!currentHousehold) throw new Error("Select a household first.");
    if (currentUser.role !== "Owner") throw new Error("Only the household Owner can edit or pin house rules.");
    const { data, error } = await getClient().from("house_rules")
      .update({ title: rule.title.trim(), detail: rule.detail.trim(), pinned: rule.pinned })
      .eq("household_id", currentHousehold.id)
      .eq("id", rule.id)
      .select("id, title, detail, icon, pinned")
      .single();
    if (error) throw error;
    if (!data) throw new Error("The house rule could not be updated.");
    setRules((old) => old.map((item) => item.id === rule.id ? data : item));
  }, [currentHousehold, currentUser.role]);

  const deleteHouseRule = useCallback(async (id: string) => {
    if (!currentHousehold) throw new Error("Select a household first.");
    if (currentUser.role !== "Owner") throw new Error("Only the household Owner can delete house rules.");
    const { error } = await getClient().from("house_rules")
      .delete()
      .eq("household_id", currentHousehold.id)
      .eq("id", id);
    if (error) throw error;
    setRules((old) => old.filter((rule) => rule.id !== id));
  }, [currentHousehold, currentUser.role]);

  const updateProfile = useCallback(async (names: ProfileNames, email: string) => {
    const client = getClient();
    const firstName = names.firstName.trim();
    const middleName = names.middleName.trim();
    const lastName = names.lastName.trim();
    if (!firstName || !lastName) throw new Error("First and last name are required.");
    const fullName = [firstName, middleName, lastName].filter(Boolean).join(" ");
    const nextEmail = email.trim();
    const { error: authError } = await client.auth.updateUser({
      ...(nextEmail.toLowerCase() !== currentUser.email.toLowerCase() ? { email: nextEmail } : {}),
      data: { full_name: fullName, first_name: firstName, middle_name: middleName, last_name: lastName },
    });
    if (authError) throw authError;
    const { error } = await client.from("profiles").update({
      full_name: fullName, first_name: firstName, middle_name: middleName, last_name: lastName, email: nextEmail,
    }).eq("id", currentUser.id);
    if (error) throw error;
    const nextUser = {
      ...currentUser, name: firstName, firstName, middleName, lastName,
      initials: initialsFor(firstName), email: nextEmail,
    };
    userRef.current = nextUser;
    setCurrentUser(nextUser);
    setMembers((old) => old.map((member) => member.id === nextUser.id ? nextUser : member));
    membersRef.current = membersRef.current.map((member) => member.id === nextUser.id ? nextUser : member);
  }, [currentUser]);

  const changeMemberRole = useCallback(async (memberId: string, role: Member["role"]) => {
    if (!currentHousehold) throw new Error("Select a household first.");
    const { error } = await getClient().from("household_members").update({ role })
      .eq("household_id", currentHousehold.id).eq("user_id", memberId);
    if (error) throw error;
    const nextMembers = membersRef.current.map((member) => member.id === memberId ? { ...member, role } : member);
    membersRef.current = nextMembers;
    setMembers(nextMembers);
    if (memberId === currentUser.id) {
      const nextUser = { ...currentUser, role };
      userRef.current = nextUser;
      setCurrentUser(nextUser);
    }
  }, [currentHousehold, currentUser]);

  const removeHouseholdMember = useCallback(async (memberId: string) => {
    if (!currentHousehold) throw new Error("Select a household first.");
    if (currentUser.role !== "Owner" && currentUser.role !== "Admin") {
      throw new Error("Only the household Owner or Admin can remove members.");
    }
    if (memberId === currentUser.id) throw new Error("Use Leave household to remove yourself.");
    const targetMember = membersRef.current.find((member) => member.id === memberId);
    if (!targetMember) throw new Error("That member is no longer in this household.");
    if (targetMember.role === "Owner") throw new Error("Transfer ownership before removing an Owner.");
    const { error } = await getClient().from("household_members").delete()
      .eq("household_id", currentHousehold.id).eq("user_id", memberId);
    if (error) throw error;
    const nextMembers = membersRef.current.filter((member) => member.id !== memberId);
    membersRef.current = nextMembers;
    setMembers(nextMembers);
  }, [currentHousehold, currentUser.id, currentUser.role]);

  const signIn = useCallback(async (email: string, password: string) => {
    const { data, error } = await getClient().auth.signInWithPassword({ email, password });
    if (error) throw error;
    if (data.user) await hydrateUser(data.user);
  }, [hydrateUser]);

  const signUp = useCallback(async (names: ProfileNames, email: string, password: string) => {
    const firstName = names.firstName.trim();
    const middleName = names.middleName.trim();
    const lastName = names.lastName.trim();
    const fullName = [firstName, middleName, lastName].filter(Boolean).join(" ");
    const { data, error } = await getClient().auth.signUp({
      email,
      password,
      options: {
        data: { full_name: fullName, first_name: firstName, middle_name: middleName, last_name: lastName },
        emailRedirectTo: webRedirectBase(),
      },
    });
    if (error) throw error;
    if (data.session?.user) {
      await hydrateUser(data.session.user);
      return true;
    }
    return false;
  }, [hydrateUser]);

  const resetPassword = useCallback(async (email: string) => {
    const redirectTo = `${webRedirectBase()}/reset-password`;
    const { error } = await getClient().auth.resetPasswordForEmail(email, { redirectTo });
    if (error) throw error;
  }, []);

  const changePassword = useCallback(async (password: string) => {
    const { error } = await getClient().auth.updateUser({ password });
    if (error) throw error;
  }, []);

  const signOut = useCallback(async () => {
    const client = getClient();
    if (currentUser.id && pushTokenRef.current) {
      const { error: tokenError } = await client.from("device_push_tokens").delete()
        .eq("user_id", currentUser.id).eq("token", pushTokenRef.current);
      if (tokenError) throw tokenError;
      pushTokenRef.current = null;
    }
    const { error } = await client.auth.signOut();
    if (error) throw error;
    clearAccount();
  }, [clearAccount, currentUser.id]);

  const uploadMedia = useCallback(async (file: File) => {
    const extension = file.name.split(".").pop()?.toLowerCase();
    const inferredType = file.type || ({ jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", mp4: "video/mp4" } as Record<string, string>)[extension || ""] || "";
    const imageTypes = ["image/jpeg", "image/png", "image/webp", "image/gif"];
    const videoTypes = ["video/mp4"];
    const isImage = imageTypes.includes(inferredType);
    const isVideo = videoTypes.includes(inferredType);
    if (!isImage && !isVideo) throw new Error("Choose a JPG, PNG, WEBP, or MP4 file.");
    if (file.size > (isVideo ? 100 : 15) * 1024 * 1024) {
      throw new Error(isVideo ? "Videos must be 100 MB or smaller." : "Images must be 15 MB or smaller.");
    }
    if (!currentHousehold || !currentUser.id) throw new Error("Join a household before uploading media.");
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "-");
    const path = `${currentHousehold.id}/${currentUser.id}/${crypto.randomUUID()}-${safeName}`;
    const storage = getClient().storage.from("household-media");
    const { data, error } = await storage.upload(path, file, { contentType: inferredType, upsert: false });
    if (error) throw error;
    const { data: signed, error: signedError } = await storage.createSignedUrl(data.path, 3600);
    if (signedError) {
      await storage.remove([data.path]);
      throw signedError;
    }
    return { path: data.path, url: signed.signedUrl };
  }, [currentHousehold, currentUser.id]);

  const uploadImage = useCallback(async (file: File) => {
    if (!file.type.startsWith("image/")) throw new Error("Choose a JPG, PNG, or WEBP image.");
    return uploadMedia(file);
  }, [uploadMedia]);

  const removeUploadedMedia = useCallback(async (paths: string[]) => {
    if (!currentHousehold || !currentUser.id) throw new Error("Sign in to manage uploaded media.");
    const ownedPaths = paths.filter((path) => path.startsWith(`${currentHousehold.id}/${currentUser.id}/`));
    if (ownedPaths.length !== paths.length) throw new Error("You can only remove media you uploaded to this household.");
    if (!ownedPaths.length) return;
    const { error } = await getClient().storage.from("household-media").remove(ownedPaths);
    if (error) throw error;
  }, [currentHousehold, currentUser.id]);

  const saveAnnouncement = useCallback(async (post: Announcement) => {
    if (!currentHousehold || !currentUser.id) throw new Error("Join a household before posting to the Board.");
    if (post.authorId && post.authorId !== currentUser.id) throw new Error("You can only edit your own Board posts.");
    const previous = announcementsRef.current.find((item) => item.id === post.id);
    if (previous && previous.authorId !== currentUser.id) throw new Error("You can only edit your own Board posts.");
    const storage = getClient().storage.from("household-media");
    const media: StoredAnnouncementMedia[] = (post.media || []).map(({ url: _url, ...item }) => item);
    const row = {
      id: post.id,
      household_id: currentHousehold.id,
      title: post.title.trim(),
      content: post.content.trim(),
      category: post.category,
      pinned: post.pinned,
      author_id: currentUser.id,
      media,
    };
    const result = previous
      ? await getClient().from("announcements").update(row)
        .eq("id", post.id).eq("household_id", currentHousehold.id).eq("author_id", currentUser.id).select("id").maybeSingle()
      : await getClient().from("announcements").insert(row).select("id").maybeSingle();
    if (result.error) throw result.error;
    if (!result.data) throw new Error("The Board post was not saved. Check that you still have permission to edit it.");
    const nextPost = { ...post, title: row.title, content: row.content, authorId: currentUser.id };
    const next = previous
      ? announcementsRef.current.map((item) => item.id === post.id ? nextPost : item)
      : [nextPost, ...announcementsRef.current];
    announcementsRef.current = next;
    setAnnouncementsState(next);
    const retained = new Set(media.map((item) => item.path));
    const removed = (previous?.media || []).map((item) => item.path).filter((path) => !retained.has(path));
    if (removed.length) {
      const { error } = await storage.remove(removed);
      if (error) notify(`The post was saved, but removed media could not be deleted. ${messageOf(error)}`, "error");
    }
  }, [currentHousehold, currentUser.id, notify]);

  const deleteAnnouncement = useCallback(async (id: string) => {
    if (!currentHousehold || !currentUser.id) throw new Error("Join a household before editing the Board.");
    const post = announcementsRef.current.find((item) => item.id === id);
    if (!post || post.authorId !== currentUser.id) throw new Error("You can only delete your own Board posts.");
    const { data, error } = await getClient().from("announcements").delete()
      .eq("id", id).eq("household_id", currentHousehold.id).eq("author_id", currentUser.id).select("id").maybeSingle();
    if (error) throw error;
    if (!data) throw new Error("The Board post could not be deleted. Check that you still have permission to remove it.");
    const next = announcementsRef.current.filter((item) => item.id !== id);
    announcementsRef.current = next;
    setAnnouncementsState(next);
    const paths = (post.media || []).map((item) => item.path);
    if (paths.length) {
      const { error: storageError } = await getClient().storage.from("household-media").remove(paths);
      if (storageError) notify(`The post was removed, but its media could not be deleted. ${messageOf(storageError)}`, "error");
    }
  }, [currentHousehold, currentUser.id, notify]);

  const setAnnouncementPinned = useCallback(async (id: string, pinned: boolean) => {
    if (!currentHousehold || !currentUser.id) throw new Error("Join a household before updating the Board.");
    const { data, error } = await getClient().from("announcements").update({ pinned })
      .eq("id", id).eq("household_id", currentHousehold.id).select("id").maybeSingle();
    if (error) throw error;
    if (!data) throw new Error("The post could not be updated.");
    const next = announcementsRef.current.map((item) => item.id === id ? { ...item, pinned } : item);
    announcementsRef.current = next;
    setAnnouncementsState(next);
  }, [currentHousehold, currentUser.id]);

  const markAllNotificationsRead = useCallback(async () => {
    if (!currentUser.id) return;
    const readAt = new Date().toISOString();
    const { error } = await getClient().from("notifications").update({ read_at: readAt }).eq("user_id", currentUser.id).is("read_at", null);
    if (error) throw error;
    setNotifications((old) => old.map((item) => ({ ...item, read: true })));
  }, [currentUser.id]);

  const markNotificationRead = useCallback(async (id: string, read: boolean) => {
    if (!currentUser.id) return;
    const { error } = await getClient().from("notifications")
      .update({ read_at: read ? new Date().toISOString() : null })
      .eq("id", id)
      .eq("user_id", currentUser.id);
    if (error) throw error;
    setNotifications((old) => old.map((item) => item.id === id ? { ...item, read } : item));
  }, [currentUser.id]);

  const loadComments = useCallback(async (target: CommentTarget, targetId: string) => {
    if (!currentHousehold?.id) return [];
    const client = getClient();
    const result = target === "announcement"
      ? await client.from("announcement_comments").select("id, user_id, body, created_at").eq("announcement_id", targetId).eq("household_id", currentHousehold.id).order("created_at", { ascending: true })
      : await client.from("lost_found_comments").select("id, user_id, body, created_at").eq("lost_found_item_id", targetId).eq("household_id", currentHousehold.id).order("created_at", { ascending: true });
    if (result.error) throw result.error;
    const rows = (result.data || []) as Array<{ id: string; user_id: string; body: string; created_at: string }>;
    const userIds = [...new Set(rows.map((row) => row.user_id))];
    const profileResult = userIds.length
      ? await client.from("profiles").select("id, first_name, full_name").in("id", userIds)
      : { data: [], error: null };
    if (profileResult.error) throw profileResult.error;
    const names = new Map(((profileResult.data || []) as Array<{ id: string; first_name?: string | null; full_name?: string | null }>).map((profile) => [profile.id, profile.first_name || profile.full_name || "Housemate"]));
    return rows.map((row) => ({ id: row.id, body: row.body, author: names.get(row.user_id) || "Housemate", authorId: row.user_id, createdAt: row.created_at }));
  }, [currentHousehold?.id]);

  const addComment = useCallback(async (target: CommentTarget, targetId: string, body: string) => {
    if (!currentUser.id || !currentHousehold?.id) throw new Error("Choose a household before commenting.");
    const text = body.trim();
    if (!text) throw new Error("Write a comment first.");
    if (text.length > 1000) throw new Error("Comments must be 1,000 characters or fewer.");
    const comment = { household_id: currentHousehold.id, user_id: currentUser.id, body: text };
    const result = target === "announcement"
      ? await getClient().from("announcement_comments").insert({ ...comment, announcement_id: targetId })
      : await getClient().from("lost_found_comments").insert({ ...comment, lost_found_item_id: targetId });
    if (result.error) throw result.error;
  }, [currentHousehold?.id, currentUser.id]);

  const updateNotificationPreferences = useCallback(async (changes: Partial<NotificationPreferences>) => {
    if (!currentUser.id) throw new Error("Sign in before changing notification preferences.");
    const next = { ...notificationPreferencesRef.current, ...changes };
    const row = {
      user_id: currentUser.id,
      board: next.board,
      packages: next.packages,
      bills: next.bills,
      lost_found: next.lostFound,
      helpies: next.helpies,
      routine_sound: next.routineSound,
      emergency_sound: next.emergencySound,
      updated_at: new Date().toISOString(),
    };
    const { error } = await getClient().from("notification_preferences").upsert(row, { onConflict: "user_id" });
    if (error) throw error;
    notificationPreferencesRef.current = next;
    setNotificationPreferences(next);
  }, [currentUser.id]);

  const reportAnnouncement = useCallback(async (post: Announcement, reason: ContentReportReason, details: string) => {
    if (!currentUser.id || !currentHousehold) throw new Error("Sign in and select a household before reporting a post.");
    if (!post.authorId || post.authorId === currentUser.id) throw new Error("You can only report another user's post.");
    const { error } = await getClient().from("content_reports").insert({
      reporter_id: currentUser.id,
      reported_user_id: post.authorId,
      household_id: currentHousehold.id,
      announcement_id: post.id,
      post_title: post.title,
      post_content: post.content,
      reason,
      details: details.trim(),
    });
    if (error?.code === "23505") throw new Error("You have already reported this post.");
    if (error) throw error;
  }, [currentHousehold, currentUser.id]);

  const getContentReports = useCallback(async () => {
    if (!isPlatformModerator) throw new Error("Only appointed Dormies moderators can review reports.");
    const { data, error } = await getClient().from("content_reports")
      .select("id, household_id, announcement_id, reported_user_id, post_title, post_content, reason, details, status, created_at, moderator_notes")
      .order("created_at", { ascending: false });
    if (error) throw error;
    return ((data || []) as ContentReportRow[]).map((report) => ({
      id: report.id,
      householdId: report.household_id,
      announcementId: report.announcement_id,
      reportedUserId: report.reported_user_id,
      title: report.post_title,
      content: report.post_content,
      reason: report.reason,
      details: report.details,
      status: report.status,
      createdAt: report.created_at,
      moderatorNotes: report.moderator_notes,
    }));
  }, [isPlatformModerator]);

  const moderateContentReport = useCallback(async (reportId: string, action: ModerationAction, suspensionDays?: number) => {
    if (!isPlatformModerator) throw new Error("Only appointed Dormies moderators can take action on reports.");
    const { error } = await getClient().functions.invoke("moderate-report", {
      body: { reportId, action, suspensionDays },
    });
    if (error) throw error;
  }, [isPlatformModerator]);

  const recordPayment = useCallback(async (billId: string, paidBy: string, method: string) => {
    const { error } = await getClient().rpc("record_bill_payment", {
      p_bill_id: billId,
      p_paid_by: paidBy,
      p_payment_method: method,
    });
    if (error) throw error;
    if (householdRef.current) await loadHouseholdData(householdRef.current.id);
  }, [loadHouseholdData]);

  const encoders = {
    announcements: (item: Announcement, householdId: string, user: Member) => ({
      id: item.id, household_id: householdId, title: item.title, content: item.content,
      category: item.category, pinned: item.pinned, author_id: item.authorId || user.id,
      media: (item.media || []).map(({ url: _url, ...stored }) => stored),
    }),
    packages: (item: PackageItem, householdId: string, user: Member) => ({
      id: item.id, household_id: householdId, name: item.name, platform: item.platform, courier: item.courier,
      tracking: item.tracking, recipient: item.recipient, registered_by: item.registeredById || user.id,
      received_by: item.receivedBy || null, received_at: item.receivedDate || null,
      status: item.status, image_path: item.imagePath || null,
    }),
    bills: (item: Bill, householdId: string, user: Member) => ({
      id: item.id, household_id: householdId, title: item.title, category: item.category, amount: item.amount,
      due_date: item.due, responsible: item.responsible, status: item.status, note: item.note || null,
      created_by: item.createdBy || user.id,
    }),
    lost_found_items: (item: FoundItem, householdId: string, user: Member) => ({
      id: item.id, household_id: householdId, title: item.title, description: item.description,
      item_type: item.type, category: item.category, location: item.location, reporter_id: item.reporterId || user.id,
      image_path: item.imagePath || null,
    }),
    emergency_alerts: (item: Alert, householdId: string, user: Member) => ({
      id: item.id, household_id: householdId, emergency_type: item.type, message: item.message,
      status: item.status, reporter_id: item.reporterId || user.id, urgency: item.urgency || "emergency",
    }),
  };

  const setAnnouncements = (action: SetStateAction<Announcement[]>) => setCollection("announcements", announcementsRef, setAnnouncementsState, action, encoders.announcements);
  const setPackages = (action: SetStateAction<PackageItem[]>) => setCollection("packages", packagesRef, setPackagesState, action, encoders.packages);
  const setBills = (action: SetStateAction<Bill[]>) => setCollection("bills", billsRef, setBillsState, action, encoders.bills);
  const setFoundItems = (action: SetStateAction<FoundItem[]>) => setCollection("lost_found_items", foundItemsRef, setFoundItemsState, action, encoders.lost_found_items);
  const setAlerts = (action: SetStateAction<Alert[]>) => {
    const previous = alertsRef.current;
    const next = typeof action === "function" ? action(previous) : action;
    alertsRef.current = next;
    setAlertsState(next);
    const activeHousehold = householdRef.current;
    const activeUser = userRef.current;
    if (!activeHousehold || !activeUser.id) return;
    void (async () => {
      try {
        await syncRows("emergency_alerts", previous, next, activeHousehold.id, encoders.emergency_alerts, activeUser);
        for (const alert of next) {
          const oldAlert = previous.find((item) => item.id === alert.id);
          if (!oldAlert) continue;
          const addedNames = alert.acknowledgements.filter((name) => !oldAlert.acknowledgements.includes(name));
          const removedNames = oldAlert.acknowledgements.filter((name) => !alert.acknowledgements.includes(name));
          for (const name of addedNames) {
            if (name !== activeUser.name) throw new Error("You can only acknowledge an alert as yourself.");
            const { error } = await getClient().from("emergency_acknowledgements").upsert(
              { alert_id: alert.id, user_id: activeUser.id },
              { onConflict: "alert_id,user_id", ignoreDuplicates: true },
            );
            if (error) throw error;
          }
          for (const name of removedNames) {
            if (name !== activeUser.name) throw new Error("You can only remove your own acknowledgement.");
            const { error } = await getClient().from("emergency_acknowledgements").delete()
              .eq("alert_id", alert.id).eq("user_id", activeUser.id);
            if (error) throw error;
          }
        }
      } catch (error) {
        notify(messageOf(error), "error");
        const reloadId = householdRef.current?.id;
        if (reloadId) void loadHouseholdData(reloadId).catch((loadError: unknown) => notify(messageOf(loadError), "error"));
      }
    })();
  };

  const createHelpiesRequest = useCallback(async (type: string, message: string, urgency: "normal" | "emergency") => {
    const activeHousehold = householdRef.current;
    const activeUser = userRef.current;
    if (!activeHousehold || !activeUser.id) throw new Error("Join a household before requesting help.");
    const alert: Alert = {
      id: crypto.randomUUID(), type, message: message.trim() || type, reporter: activeUser.name,
      reporterId: activeUser.id, date: new Date().toISOString(), status: "Active", acknowledgements: [], urgency,
    };
    const { data, error } = await getClient().from("emergency_alerts")
      .insert(encoders.emergency_alerts(alert, activeHousehold.id, activeUser))
      .select("id")
      .single();
    if (error) throw new Error(`Helpies request could not be sent. ${messageOf(error)}`);
    if (!data) throw new Error("Helpies request could not be confirmed by the server. Please try again.");
    const next = [alert, ...alertsRef.current];
    alertsRef.current = next;
    setAlertsState(next);
  }, []);

  const value: AppContextValue = {
    configured: isSupabaseConfigured,
    loading,
    authenticated,
    currentUser,
    household: currentHousehold ? `${currentHousehold.name} · ${currentHousehold.address}` : "No household · Set one up",
    householdId: currentHousehold?.id || null,
    currentHousehold,
    households,
    isPlatformModerator,
    members,
    rules,
    notifications,
    notificationPreferences,
    payments,
    announcements,
    setAnnouncements,
    packages,
    setPackages,
    bills,
    setBills,
    foundItems,
    setFoundItems,
    alerts,
    setAlerts,
    createHelpiesRequest,
    toast,
    notify,
    dark,
    setDark,
    selectHousehold,
    createHousehold,
    deleteHousehold,
    joinHousehold,
    rotateInvite,
    leaveHousehold,
    updateProfile,
    createHouseRule,
    updateHouseRule,
    deleteHouseRule,
    changeMemberRole,
    removeHouseholdMember,
    signIn,
    signUp,
    resetPassword,
    changePassword,
    signOut,
    uploadImage,
    uploadMedia,
    removeUploadedMedia,
    saveAnnouncement,
    setAnnouncementPinned,
    deleteAnnouncement,
    markAllNotificationsRead,
    markNotificationRead,
    updateNotificationPreferences,
    loadComments,
    addComment,
    reportAnnouncement,
    getContentReports,
    moderateContentReport,
    recordPayment,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const value = useContext(AppContext);
  if (!value) throw new Error("useApp must be used within AppProvider");
  return value;
}
