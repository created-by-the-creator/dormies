import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { z } from "zod";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Capacitor } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";
import { PushNotifications } from "@capacitor/push-notifications";
import { ArrowDownToLine, ArrowDownUp, ArrowRight, Bell, CalendarDays, Check, ChevronRight, CircleDollarSign, Clock3, DoorOpen, Ellipsis, FileText, Flag, HandHelping, Heart, ImagePlus, MapPin, MessageCircle, Package, Pencil, Pin, Play, Plus, QrCode, ScanLine, Send, ShieldCheck, Siren, Trash2, TriangleAlert, Users, WalletCards, X } from "lucide-react";
import { useApp } from "./context";
import { Avatar, Badge, BrandLogo, Button, Card, EmptyState, Field, FilterPills, Form, inputClass, Modal, ModalActions, PageTitle, SearchBox } from "./components";
import { InviteQrCode, InviteQrScanner } from "./qr";
import { daysUntilDue, formatDate, formatPeso, type Alert, type Announcement, type AnnouncementMedia, type Bill, type CommentTarget, type ContentReport, type ContentReportReason, type FoundItem, type HouseRule, type Member, type NotificationPreferences, type PackageItem } from "./data";
import { supabase } from "./supabase";
const textInput = (props: React.InputHTMLAttributes<HTMLInputElement>) => <input className={inputClass} {...props} />;
const isIosDevice = () => /iPhone|iPad|iPod/i.test(navigator.userAgent)
  || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const landingFeatures = [
  { icon: FileText, title: "The Board", description: "Share household updates and keep important notes easy to find." },
  { icon: CircleDollarSign, title: "DueBuddy", description: "Keep shared bills, due dates, and payment history together." },
  { icon: Package, title: "PackagePal", description: "Log deliveries so housemates know what has arrived." },
  { icon: MapPin, title: "Lost & Found", description: "Post household items and help them find their way back." },
  { icon: ShieldCheck, title: "Helpies", description: "Send a household safety alert when someone needs help." },
  { icon: Users, title: "Household tools", description: "Set up your household, manage invitations, and share house rules." },
];
const apkDownloadPath = "/Dormies.apk";
type BoardDraftMedia = { file: File; url: string; type: "image" | "video"; mimeType: string; duration?: number };
const boardImageMimes = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const boardMimeFromFile = (file: File) => file.type || ({ jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", mp4: "video/mp4" } as Record<string, string>)[file.name.split(".").pop()?.toLowerCase() || ""] || "";
const boardVideoDuration = (file: File) => new Promise<number>((resolve, reject) => {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.preload = "metadata";
  video.onloadedmetadata = () => { URL.revokeObjectURL(url); resolve(video.duration); };
  video.onerror = () => { URL.revokeObjectURL(url); reject(new Error("This MP4 could not be previewed.")); };
  video.src = url;
});

export function NotificationsPage() {
  const { notifications, markAllNotificationsRead, markNotificationRead, notify } = useApp();
  const hasUnread = notifications.some((item) => !item.read);
  const markAllRead = () => {
    void markAllNotificationsRead()
      .then(() => notify("You're all caught up", "info"))
      .catch((error: unknown) => notify(error instanceof Error ? error.message : "Could not update notifications.", "error"));
  };
  return <div className="page-stack notifications-page">
    <PageTitle eyebrow="YOUR HOUSEHOLD" title="Notifications" description="Everything happening in your shared home." action={<Button variant="outline" size="sm" onClick={markAllRead} disabled={!hasUnread}><Check size={14} /> Mark all read</Button>} />
    {notifications.length ? <Card className="notification-page-list">{notifications.map((item) => <div className={`notification-page-row ${item.read ? "" : "notification-unread"}`} key={item.id}>
      <span className={`notification-dot ${item.kind === "alert" ? "dot-red" : item.kind === "package" ? "dot-green" : "dot-amber"}`} />
      <div className="notification-page-copy"><b>{item.title}</b><p>{item.message}</p><small>{formatDate(item.date)}</small></div>
      {!item.read && <span className="notification-unread-label">New</span>}
      <button type="button" className="notification-row-action" onClick={() => void markNotificationRead(item.id, !item.read).catch((error: unknown) => notify(error instanceof Error ? error.message : "Could not update this notification.", "error"))} aria-label={item.read ? `Mark ${item.title} as unread` : `Mark ${item.title} as read`}>
        {item.read ? "Mark unread" : "Mark read"}
      </button>
    </div>)}</Card> : <EmptyState title="No notifications yet" description="Updates from your household will show up here." />}
  </div>;
}

function CommentSection({ target, targetId }: { target: CommentTarget; targetId: string }) {
  const { loadComments, addComment, notify } = useApp();
  const [open, setOpen] = useState(false);
  const [comments, setComments] = useState<Awaited<ReturnType<typeof loadComments>>>([]);
  const [body, setBody] = useState("");
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const targetColumn = target === "announcement" ? "announcement_id" : "lost_found_item_id";
  const table = target === "announcement" ? "announcement_comments" : "lost_found_comments";
  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      setComments(await loadComments(target, targetId));
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not load comments.", "error");
    } finally {
      setLoading(false);
    }
  }, [loadComments, notify, target, targetId]);
  useEffect(() => {
    if (!open) return;
    void refresh();
    const client = supabase;
    if (!client) return;
    const channel = client.channel(`comments:${target}:${targetId}`)
      .on("postgres_changes", { event: "*", schema: "public", table, filter: `${targetColumn}=eq.${targetId}` }, () => void refresh())
      .subscribe();
    return () => { void client.removeChannel(channel); };
  }, [open, refresh, table, target, targetColumn, targetId]);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!body.trim() || submitting) return;
    setSubmitting(true);
    try {
      await addComment(target, targetId, body);
      setBody("");
      await refresh();
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not add your comment.", "error");
    } finally {
      setSubmitting(false);
    }
  };
  return <section className="comment-section" aria-label="Comments">
    <button type="button" className="comment-toggle" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
      <MessageCircle size={15} /> {open ? "Hide comments" : "Comments"} {comments.length > 0 && <span className="comment-count">{comments.length}</span>}
    </button>
    {open && <div className="comment-thread">
      {loading && comments.length === 0 ? <p className="comment-empty" role="status">Loading comments…</p> : comments.length ? <div className="comment-list">{comments.map((comment) => <article className="comment-row" key={comment.id}><div className="comment-avatar" aria-hidden="true">{comment.author.split(/\s+/).map((part) => part[0]).slice(0, 2).join("").toUpperCase()}</div><div className="comment-copy"><div className="comment-meta"><b>{comment.author}</b><time dateTime={comment.createdAt}>{formatDate(comment.createdAt)}</time></div><p>{comment.body}</p></div></article>)}</div> : <p className="comment-empty">No comments yet. Add the first one.</p>}
      <form className="comment-form" onSubmit={(event) => void submit(event)}><label className="sr-only" htmlFor={`comment-${target}-${targetId}`}>Write a comment</label><textarea id={`comment-${target}-${targetId}`} className="textarea" rows={2} maxLength={1000} placeholder="Add a helpful comment…" value={body} onChange={(event) => setBody(event.target.value)} /><div className="comment-form-footer"><small>{body.length}/1000</small><Button size="sm" type="submit" disabled={submitting || !body.trim()}><Send size={13} /> {submitting ? "Posting…" : "Comment"}</Button></div></form>
    </div>}
  </section>;
}

export function DashboardPage() {
  const { household, currentUser, members, rules, notifications, announcements, packages, bills, alerts, setAlerts, createHouseRule, updateHouseRule, deleteHouseRule, notify, markAllNotificationsRead } = useApp();
  const [ruleModalOpen, setRuleModalOpen] = useState(false);
  const [ruleTitle, setRuleTitle] = useState("");
  const [ruleDetail, setRuleDetail] = useState("");
  const [editingRule, setEditingRule] = useState<HouseRule | null>(null);
  const [deletingRule, setDeletingRule] = useState<HouseRule | null>(null);
  const isHouseholdOwner = currentUser.role === "Owner";
  const upcoming = bills.filter((bill) => bill.status === "Upcoming").slice(0, 2);
  const newPackages = packages.filter((item) => item.status === "Arrived" || item.status === "Expected").slice(0, 2);
  const newUpdates = announcements.length;
  const liveAlert = alerts.find((alert) => alert.status === "Active");
  const dateLabel = new Intl.DateTimeFormat("en-PH", { weekday: "long", month: "long", day: "numeric" }).format(new Date()).toUpperCase();
  const saveRule = async (event: FormEvent) => {
    event.preventDefault();
    if (!ruleTitle.trim()) return;
    try {
      if (editingRule) {
        await updateHouseRule({ ...editingRule, title: ruleTitle, detail: ruleDetail });
      } else {
        await createHouseRule(ruleTitle, ruleDetail);
      }
      setRuleModalOpen(false);
      setEditingRule(null);
      setRuleTitle("");
      setRuleDetail("");
      notify(editingRule ? "House rule updated" : "House rule added");
    } catch (error) {
      notify(error instanceof Error ? error.message : "The house rule could not be saved.", "error");
    }
  };
  const openNewRule = () => {
    setEditingRule(null);
    setRuleTitle("");
    setRuleDetail("");
    setRuleModalOpen(true);
  };
  const openRuleEditor = (rule: HouseRule) => {
    setEditingRule(rule);
    setRuleTitle(rule.title);
    setRuleDetail(rule.detail);
    setRuleModalOpen(true);
  };
  const toggleRulePin = async (rule: HouseRule) => {
    try {
      await updateHouseRule({ ...rule, pinned: !rule.pinned });
      notify(rule.pinned ? "House rule unpinned" : "House rule pinned");
    } catch (error) {
      notify(error instanceof Error ? error.message : "The house rule could not be updated.", "error");
    }
  };
  const confirmDeleteRule = async () => {
    if (!deletingRule) return;
    try {
      await deleteHouseRule(deletingRule.id);
      setDeletingRule(null);
      notify("House rule deleted");
    } catch (error) {
      notify(error instanceof Error ? error.message : "The house rule could not be deleted.", "error");
    }
  };
  return <div className="page-stack">
    <div className="welcome-strip"><div><div className="eyebrow">{dateLabel}</div><h1>Welcome home, {currentUser.name.split(" ")[0]} <span className="wave">☀</span></h1><p>Home feels better when everyone's in the loop.</p></div><div className="home-household"><span className="house-icon">⌂</span><div><b>{household.split(" · ")[0]}</b><small>{household.split(" · ")[1]} · {members.length} members</small></div><ChevronRight size={17} /></div></div>
    {liveAlert && <div className="active-alert-banner"><div className="alert-icon"><TriangleAlert size={20} /></div><div className="alert-copy"><div><Badge>Active</Badge><span className="alert-caption">SAFETY ALERT · {liveAlert.type.toUpperCase()}</span></div><strong>{liveAlert.message}</strong><small>Reported by {liveAlert.reporter} · {liveAlert.date}</small></div><Link to="/app/helpies" className="alert-view">View alert <ArrowRight size={15} /></Link><button className="banner-dismiss" aria-label="Acknowledge safety alert" onClick={() => { setAlerts((old) => old.map((item) => item.id === liveAlert.id && !item.acknowledgements.includes(currentUser.name) ? { ...item, acknowledgements: [...item.acknowledgements, currentUser.name] } : item)); notify("You've acknowledged the safety alert"); }}><Check size={17} /></button></div>}
    <section className="section-block"><div className="section-heading"><div><div className="section-kicker">LIVING WELL, TOGETHER</div><h2>House rules & agreements</h2></div>{isHouseholdOwner && <Button size="sm" onClick={openNewRule}><Plus size={15} /> Add a rule</Button>}</div>
      {rules.length ? <div className="rules-grid">{rules.slice().sort((a, b) => Number(b.pinned) - Number(a.pinned)).map((rule, index) => <HouseRuleCard key={rule.id} rule={rule} index={index} canManage={isHouseholdOwner} onPin={() => void toggleRulePin(rule)} onEdit={() => openRuleEditor(rule)} onDelete={() => setDeletingRule(rule)} />)}</div> : <EmptyState title="No house rules yet" description="Your household's agreements will appear here once they are added." action={isHouseholdOwner ? <Button size="sm" onClick={openNewRule}>Add the first rule</Button> : undefined} />}
    </section>
    <section className="section-block"><div className="section-heading"><div><div className="section-kicker">YOUR HOME, AT A GLANCE</div><h2>Quick access</h2></div></div>
      <div className="quick-grid">
        <Link to="/app/packages" className="quick-card"><span className="quick-icon quick-peach"><Package size={20} /></span><span className="quick-card-copy"><b>PackagePal</b><small>{newPackages.length} packages to check</small></span><ArrowRight size={16} /></Link>
        <Link to="/app/bills" className="quick-card"><span className="quick-icon quick-blue"><WalletCards size={20} /></span><span className="quick-card-copy"><b>DueBuddy</b><small>{upcoming.length} bills coming up</small></span><ArrowRight size={16} /></Link>
        <Link to="/app/board" className="quick-card"><span className="quick-icon quick-green"><FileText size={20} /></span><span className="quick-card-copy"><b>The Board</b><small>{newUpdates} new update{newUpdates === 1 ? "" : "s"}</small></span><ArrowRight size={16} /></Link>
        <Link to="/app/helpies" className="quick-card"><span className="quick-icon quick-red"><Heart size={20} /></span><span className="quick-card-copy"><b>Helpies</b><small>{alerts.filter((a) => a.status === "Active").length ? "1 active safety alert" : "Your home is safe"}</small></span><ArrowRight size={16} /></Link>
      </div>
    </section>
    <div className="dashboard-grid">
      <section className="section-block"><div className="section-heading"><div><div className="section-kicker">THE LATEST</div><h2>Recent announcements</h2></div><Link to="/app/board" className="text-link">See board <ArrowRight size={14} /></Link></div>
        <Card className="preview-card announcement-preview">{announcements.length ? announcements.slice(0, 3).map((post) => <div className="preview-row" key={post.id}><Avatar initials={post.initials} size="sm" /><div className="preview-row-content"><div className="preview-title-line"><b>{post.title}</b>{post.pinned && <Pin size={12} />}</div><p>{post.author} · {formatDate(post.date)}</p></div><Badge>{post.category}</Badge></div>) : <EmptyState title="No announcements yet" description="Household posts will show up here." />}</Card>
      </section>
      <section className="section-block"><div className="section-heading"><div><div className="section-kicker">AT THE DOOR</div><h2>Recent packages</h2></div><Link to="/app/packages" className="text-link">See all <ArrowRight size={14} /></Link></div>
        <Card className="preview-card">{packages.length ? packages.slice(0, 3).map((item) => <div className="preview-row" key={item.id}>{item.image ? <img className="preview-thumb" src={item.image} alt="" /> : <span className="preview-thumb preview-thumb-empty"><Package size={16} /></span>}<div className="preview-row-content"><b>{item.name}</b><p>{item.platform} · For {item.recipient}</p></div><Badge>{item.status}</Badge></div>) : <EmptyState title="No packages yet" description="Logged deliveries will show up here." />}</Card>
      </section>
      <section className="section-block"><div className="section-heading"><div><div className="section-kicker">KEEP ON TOP OF IT</div><h2>Upcoming bills</h2></div><Link to="/app/bills" className="text-link">See all <ArrowRight size={14} /></Link></div>
        <Card className="preview-card">{bills.filter((bill) => bill.status === "Upcoming").length ? bills.filter((bill) => bill.status === "Upcoming").slice(0, 3).map((bill) => <div className="preview-row" key={bill.id}><span className="money-icon"><CircleDollarSign size={17} /></span><div className="preview-row-content"><b>{bill.title}</b><p>{formatDate(bill.due)} · {bill.responsible}</p></div><strong className="preview-amount">{formatPeso(bill.amount)}</strong></div>) : <EmptyState title="No upcoming bills" description="Bills due from your household will show up here." />}</Card>
      </section>
      <section className="section-block"><div className="section-heading"><div><div className="section-kicker">YOUR HOUSEHOLD UPDATES</div><h2>Recent notifications</h2></div><button className="text-link" onClick={() => void markAllNotificationsRead().then(() => notify("You're all caught up", "info")).catch((error: unknown) => notify(error instanceof Error ? error.message : "Could not update notifications.", "error"))}>Mark all read <Check size={14} /></button></div>
        <Card className="preview-card notifications-preview">{notifications.length ? notifications.slice(0, 3).map((item) => <div className="preview-row" key={item.id}><span className={`feed-dot ${item.kind === "alert" ? "feed-red" : item.kind === "package" ? "feed-green" : "feed-blue"}`} /><div className="preview-row-content"><b>{item.title}</b><p>{item.message} · {formatDate(item.date)}</p></div></div>) : <EmptyState title="No notifications" description="You're all caught up." />}</Card>
      </section>
    </div>
    <div className="bottom-note"><span>☕</span> Small things make a shared home feel like home.</div>
    <Modal open={ruleModalOpen} onClose={() => setRuleModalOpen(false)} title={editingRule ? "Edit house rule" : "Add a house rule"} description="Set a clear, considerate agreement for everyone in your household."><Form onSubmit={saveRule} className="form-stack"><Field label="Rule title">{textInput({ autoFocus: true, required: true, maxLength: 100, placeholder: "e.g. Quiet hours start at 10 PM", value: ruleTitle, onChange: (event) => setRuleTitle(event.target.value) })}</Field><Field label="Details (optional)"><textarea className="textarea" rows={3} maxLength={500} placeholder="Add helpful context for your housemates." value={ruleDetail} onChange={(event) => setRuleDetail(event.target.value)} /></Field><ModalActions><Button variant="outline" type="button" onClick={() => setRuleModalOpen(false)}>Cancel</Button><Button type="submit">{editingRule ? "Save changes" : "Add rule"}</Button></ModalActions></Form></Modal>
    <Modal open={Boolean(deletingRule)} onClose={() => setDeletingRule(null)} title="Delete house rule?" description="This removes the agreement from your household for everyone."><div className="form-stack"><p className="confirm-copy"><b>{deletingRule?.title}</b> will be permanently deleted.</p><ModalActions><Button variant="outline" onClick={() => setDeletingRule(null)}>Cancel</Button><Button variant="danger" onClick={() => void confirmDeleteRule()}>Delete rule</Button></ModalActions></div></Modal>
  </div>;
}

function HouseRuleCard({ rule, index, canManage, onPin, onEdit, onDelete }: { rule: HouseRule; index: number; canManage: boolean; onPin: () => void; onEdit: () => void; onDelete: () => void }) {
  const [menu, setMenu] = useState(false);
  return <Card className="rule-card">
    <span className={`rule-symbol rule-symbol-${index % 3}`}>{rule.icon === "moon" ? "☾" : rule.icon === "users" ? "↗" : "✳"}</span>
    <div className="rule-card-copy"><b>{rule.title}</b><p>{rule.detail}</p></div>
    {rule.pinned && <span className="pinned-label"><Pin size={12} /> Pinned</span>}
    {canManage ? <div className="menu-wrap"><button className="icon-btn" aria-label={`Options for ${rule.title}`} aria-expanded={menu} onClick={() => setMenu(!menu)}><Ellipsis size={18} /></button>{menu && <div className="action-menu"><button onClick={() => { onPin(); setMenu(false); }}><Pin size={14} />{rule.pinned ? "Unpin rule" : "Pin for everyone"}</button><button onClick={() => { onEdit(); setMenu(false); }}><Pencil size={14} />Edit rule</button><button className="danger-menu" onClick={() => { onDelete(); setMenu(false); }}><Trash2 size={14} />Delete rule</button></div>}</div> : !rule.pinned && <ChevronRight size={16} className="subtle-icon" />}
  </Card>;
}

export function BoardPage() {
  const { announcements, saveAnnouncement, setAnnouncementPinned, deleteAnnouncement, uploadMedia, removeUploadedMedia, currentUser, reportAnnouncement, notify } = useApp();
  const [filter, setFilter] = useState("All");
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Announcement | null>(null);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [category, setCategory] = useState("General");
  const [draftMedia, setDraftMedia] = useState<BoardDraftMedia[]>([]);
  const draftMediaRef = useRef<BoardDraftMedia[]>([]);
  const [savingPost, setSavingPost] = useState(false);
  const [checkingMedia, setCheckingMedia] = useState(false);
  const [viewingMedia, setViewingMedia] = useState<AnnouncementMedia | null>(null);
  const [reportingPost, setReportingPost] = useState<Announcement | null>(null);
  const [reportReason, setReportReason] = useState<ContentReportReason>("inappropriate_content");
  const [reportDetails, setReportDetails] = useState("");
  const [reportSubmitting, setReportSubmitting] = useState(false);
  useEffect(() => () => draftMediaRef.current.forEach((item) => URL.revokeObjectURL(item.url)), []);
  const replaceDraftMedia = (next: BoardDraftMedia[]) => { draftMediaRef.current = next; setDraftMedia(next); };
  const resetComposer = () => {
    draftMediaRef.current.forEach((item) => URL.revokeObjectURL(item.url));
    replaceDraftMedia([]);
    setOpen(false); setEditing(null); setTitle(""); setContent(""); setCategory("General");
  };
  const filters = ["All", "General", "Events", "Urgent", "Maintenance", "Social"];
  const matches = announcements.filter((post) => (filter === "All" || post.category === filter) && `${post.title} ${post.content} ${post.author}`.toLowerCase().includes(search.toLowerCase()));
  const pinned = matches.filter((post) => post.pinned);
  const other = matches.filter((post) => !post.pinned);
  const startEdit = (post: Announcement) => { resetComposer(); setEditing(post); setTitle(post.title); setContent(post.content); setCategory(post.category); setOpen(true); };
  const startNewPost = () => { resetComposer(); setOpen(true); };
  const addMediaFiles = async (files: File[]) => {
    setCheckingMedia(true);
    const existing = editing?.media || [];
    const next = [...draftMedia];
    try {
      for (const file of files) {
        const mime = boardMimeFromFile(file);
        const isImage = boardImageMimes.includes(mime);
        const isVideo = mime === "video/mp4";
        if (!isImage && !isVideo) { notify("Choose JPG, PNG, WEBP, GIF, or MP4 files.", "error"); continue; }
        if (file.size > (isVideo ? 100 : 15) * 1024 * 1024) { notify(isVideo ? "Videos must be 100 MB or smaller." : "Images must be 15 MB or smaller.", "error"); continue; }
        if (existing.length + next.length >= 5) { notify("A Board post can include up to 5 photos or videos.", "info"); break; }
        if (next.reduce((sum, item) => sum + item.file.size, 0) + existing.reduce((sum, item) => sum + item.size, 0) + file.size > 100 * 1024 * 1024) {
          notify("Keep the combined media in a post under 100 MB.", "error"); continue;
        }
        try {
          const duration = isVideo ? await boardVideoDuration(file) : undefined;
          if (duration !== undefined && (!Number.isFinite(duration) || duration > 60)) { notify("Videos must be 1 minute or shorter.", "error"); continue; }
          next.push({ file, url: URL.createObjectURL(file), type: isVideo ? "video" : "image", mimeType: mime, duration });
        } catch (error) {
          notify(error instanceof Error ? error.message : "This media could not be previewed.", "error");
        }
      }
      replaceDraftMedia(next);
    } finally {
      setCheckingMedia(false);
    }
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (savingPost || !title.trim() || (!content.trim() && !editing?.media?.length && !draftMedia.length)) return;
    setSavingPost(true);
    const uploaded: AnnouncementMedia[] = [];
    try {
      for (const draft of draftMedia) {
        const stored = await uploadMedia(draft.file);
        uploaded.push({ ...stored, type: draft.type, mimeType: draft.mimeType, name: draft.file.name, size: draft.file.size, duration: draft.duration });
      }
      const post: Announcement = {
        id: editing?.id || crypto.randomUUID(), title: title.trim(), content: content.trim(), category,
        author: editing?.author || currentUser.name, initials: editing?.initials || currentUser.initials,
        authorId: editing?.authorId || currentUser.id, date: editing?.date || new Date().toISOString(),
        pinned: editing?.pinned || false, media: [...(editing?.media || []), ...uploaded],
      };
      await saveAnnouncement(post);
      notify(editing ? "Announcement updated" : "Announcement posted", "success");
      resetComposer();
    } catch (error) {
      if (uploaded.length) {
        try { await removeUploadedMedia(uploaded.map((item) => item.path)); }
        catch (cleanupError) { notify(`The upload could not be completed and some media may need cleanup. ${cleanupError instanceof Error ? cleanupError.message : ""}`, "error"); }
      }
      notify(error instanceof Error ? error.message : "The announcement could not be saved.", "error");
    } finally {
      setSavingPost(false);
    }
  };
  const togglePin = (post: Announcement) => {
    void setAnnouncementPinned(post.id, !post.pinned).catch((error: unknown) => notify(error instanceof Error ? error.message : "The post could not be updated.", "error"));
  };
  const removePost = (post: Announcement) => {
    void deleteAnnouncement(post.id).then(() => notify("Announcement removed", "success"))
      .catch((error: unknown) => notify(error instanceof Error ? error.message : "The post could not be removed.", "error"));
  };
  const submitReport = async (event: FormEvent) => {
    event.preventDefault();
    if (!reportingPost || reportSubmitting) return;
    setReportSubmitting(true);
    try {
      await reportAnnouncement(reportingPost, reportReason, reportDetails);
      notify("Report submitted for moderator review. Thank you for helping keep The Board safe.", "success");
      setReportingPost(null);
      setReportDetails("");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not submit this report.", "error");
    } finally {
      setReportSubmitting(false);
    }
  };
  return <div className="page-stack">
    <PageTitle eyebrow="A LITTLE NOTE GOES A LONG WAY" title="The Board" description="Share updates, make plans, and keep everyone in the loop." action={<Button onClick={startNewPost}><Plus size={17} /> New post</Button>} />
    <Card className="board-toolbar"><SearchBox value={search} onChange={setSearch} placeholder="Search the board" /><FilterPills options={filters} value={filter} onChange={setFilter} /></Card>
    {pinned.length > 0 && <section className="board-section"><div className="section-heading compact"><div><div className="section-kicker">KEPT CLOSE</div><h2><Pin size={15} /> Pinned for everyone</h2></div><span className="count-label">{pinned.length} posts</span></div><div className="board-grid">{pinned.map((post) => <AnnouncementCard key={post.id} post={post} canReport={Boolean(post.authorId && post.authorId !== currentUser.id)} canEdit={post.authorId === currentUser.id} onOpenMedia={setViewingMedia} onReport={() => { setReportingPost(post); setReportReason("inappropriate_content"); setReportDetails(""); }} onPin={() => togglePin(post)} onEdit={() => startEdit(post)} onDelete={() => removePost(post)} />)}</div></section>}
    <section className="board-section"><div className="section-heading compact"><div><div className="section-kicker">FROM YOUR HOUSEHOLD</div><h2>All updates</h2></div><span className="count-label">{matches.length} posts</span></div>{other.length ? <div className="board-grid">{other.map((post) => <AnnouncementCard key={post.id} post={post} canReport={Boolean(post.authorId && post.authorId !== currentUser.id)} canEdit={post.authorId === currentUser.id} onOpenMedia={setViewingMedia} onReport={() => { setReportingPost(post); setReportReason("inappropriate_content"); setReportDetails(""); }} onPin={() => togglePin(post)} onEdit={() => startEdit(post)} onDelete={() => removePost(post)} />)}</div> : <EmptyState title="Nothing here just yet" description={search ? "Try a different search or category." : "Share the first update with your household."} action={<Button size="sm" onClick={startNewPost}><Plus size={15} /> Write a post</Button>} />}</section>
    <Modal open={open} onClose={() => { if (!savingPost && !checkingMedia) resetComposer(); }} title={editing ? "Edit announcement" : "Write an announcement"} description="Add photos or a short video to share a moment with your household.">
      <Form onSubmit={submit} className="form-stack"><Field label="Title">{textInput({ autoFocus: true, placeholder: "What's happening?", value: title, onChange: (event) => setTitle(event.target.value), required: true, maxLength: 80 })}</Field><Field label="Caption or message" hint="Add a caption for your photos or video."><textarea className="textarea" placeholder="Add a little more detail..." value={content} onChange={(event) => setContent(event.target.value)} required={!draftMedia.length && !editing?.media?.length} rows={3} maxLength={2000} /></Field><Field label="Category"><select className="input" value={category} onChange={(event) => setCategory(event.target.value)}>{filters.slice(1).map((item) => <option key={item}>{item}</option>)}</select></Field>
        <Field label="Photos or video" hint="JPG, PNG, WEBP, GIF or MP4 · up to 5 files · videos up to 1 minute."><label className="upload-box"><ImagePlus size={20} /><span>{checkingMedia ? "Checking selected media…" : "Add photos or MP4 video"}</span><small>Images up to 15 MB · videos up to 100 MB</small><input type="file" accept="image/jpeg,image/png,image/webp,image/gif,video/mp4" multiple disabled={savingPost || checkingMedia} onChange={(event) => { void addMediaFiles(Array.from(event.target.files || [])); event.target.value = ""; }} /></label></Field>
        {(editing?.media?.length || draftMedia.length) ? <div className="board-media-preview-grid">{(editing?.media || []).map((media) => <div className="board-media-preview" key={media.path}>{media.type === "video" ? <video src={media.url} controls playsInline /> : <img src={media.url} alt={media.name} />}<button type="button" className="icon-btn" aria-label={`Remove ${media.name}`} disabled={savingPost} onClick={() => setEditing((old) => old ? { ...old, media: (old.media || []).filter((item) => item.path !== media.path) } : old)}><X size={16} /></button></div>)}{draftMedia.map((media, index) => <div className="board-media-preview" key={media.url}>{media.type === "video" ? <video src={media.url} controls playsInline /> : <img src={media.url} alt={media.file.name} />}<button type="button" className="icon-btn" aria-label={`Remove ${media.file.name}`} disabled={savingPost} onClick={() => { URL.revokeObjectURL(media.url); replaceDraftMedia(draftMedia.filter((_, i) => i !== index)); }}><X size={16} /></button></div>)}</div> : null}
        <ModalActions><Button variant="outline" type="button" disabled={savingPost || checkingMedia} onClick={resetComposer}>Cancel</Button><Button type="submit" disabled={savingPost || checkingMedia}>{savingPost ? "Uploading and saving…" : editing ? "Save changes" : "Post to the board"}</Button></ModalActions></Form>
    </Modal>
    <Modal open={Boolean(viewingMedia)} onClose={() => setViewingMedia(null)} title={viewingMedia?.name || "Board media"}><div className="board-media-viewer">{viewingMedia?.type === "video" ? <video src={viewingMedia.url} controls autoPlay playsInline /> : viewingMedia && <img src={viewingMedia.url} alt={viewingMedia.name} />}</div></Modal>
    <Modal open={!!reportingPost} onClose={() => setReportingPost(null)} title="Report this post" description="Reports are reviewed by appointed Dormies moderators. Submitting a report does not automatically penalize anyone.">
      <Form onSubmit={submitReport} className="form-stack">
        <Field label="Reason"><select className="input" value={reportReason} onChange={(event) => setReportReason(event.target.value as ContentReportReason)}><option value="inappropriate_content">Inappropriate content</option><option value="harassment_or_threats">Harassment or threats</option><option value="false_or_misleading">False or misleading information</option><option value="financial_misinformation">Misleading financial information</option><option value="other">Other</option></select></Field>
        <Field label="Additional details (optional)">{<textarea className="textarea" placeholder="Share context that will help moderators review this report." value={reportDetails} onChange={(event) => setReportDetails(event.target.value)} maxLength={1000} rows={4} />}</Field>
        <small className="report-guidance">False reports, harassment, threats, and misleading financial information are prohibited.</small>
        <ModalActions><Button variant="outline" type="button" onClick={() => setReportingPost(null)}>Cancel</Button><Button type="submit" disabled={reportSubmitting}>{reportSubmitting ? "Submitting…" : "Submit report"}</Button></ModalActions>
      </Form>
    </Modal>
  </div>;
}

const reportReasonLabels: Record<ContentReportReason, string> = {
  inappropriate_content: "Inappropriate content",
  harassment_or_threats: "Harassment or threats",
  false_or_misleading: "False or misleading information",
  financial_misinformation: "Misleading financial information",
  other: "Other",
};

export function ModerationPage() {
  const { isPlatformModerator, getContentReports, moderateContentReport, notify } = useApp();
  const [reports, setReports] = useState<ContentReport[]>([]);
  const [loadingReports, setLoadingReports] = useState(true);
  const [workingId, setWorkingId] = useState<string | null>(null);
  const [suspensionDays, setSuspensionDays] = useState(7);

  const refresh = async () => {
    setLoadingReports(true);
    try {
      setReports(await getContentReports());
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not load reports.", "error");
    } finally {
      setLoadingReports(false);
    }
  };

  useEffect(() => {
    if (isPlatformModerator) void refresh();
    else setLoadingReports(false);
  }, [isPlatformModerator]);

  const decide = async (reportId: string, action: "dismiss" | "remove_post" | "suspend" | "terminate") => {
    if (action === "terminate" && !window.confirm("Terminate this account and anonymize its profile? This action cannot be undone.")) return;
    setWorkingId(reportId);
    try {
      await moderateContentReport(reportId, action, suspensionDays);
      notify(action === "dismiss" ? "Report dismissed." : "Report reviewed and action recorded.", "success");
      await refresh();
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not review this report.", "error");
    } finally {
      setWorkingId(null);
    }
  };

  if (!isPlatformModerator) return <div className="page-stack"><PageTitle eyebrow="DORMIES SAFETY" title="Moderation" description="This area is only available to appointed Dormies moderators." /><Card className="moderation-notice"><ShieldCheck size={20} /><p>Moderator access is assigned by the Dormies backend administrator.</p></Card></div>;

  const pendingCount = reports.filter((report) => report.status === "pending").length;
  return <div className="page-stack">
    <PageTitle eyebrow="DORMIES SAFETY" title="Report review" description="Review Board reports and take action only when a violation is verified." action={<Button variant="outline" size="sm" onClick={() => void refresh()} disabled={loadingReports}><ArrowDownUp size={14} /> Refresh</Button>} />
    <div className="moderation-summary"><b>{pendingCount}</b> {pendingCount === 1 ? "report needs" : "reports need"} review</div>
    {loadingReports ? <Card className="moderation-notice">Loading reports…</Card> : reports.length ? <div className="moderation-list">{reports.map((report) => <Card className="moderation-report" key={report.id}>
      <div className="moderation-report-head"><Badge>{report.status === "pending" ? "Pending review" : report.status === "verified" ? "Verified" : "Dismissed"}</Badge><small>{formatDate(report.createdAt)}</small></div>
      <h2>{report.title}</h2><p className="moderation-post-copy">{report.content}</p>
      <dl className="moderation-details"><dt>Reason</dt><dd>{reportReasonLabels[report.reason]}</dd><dt>Household</dt><dd>{report.householdId}</dd>{report.details && <><dt>Reporter details</dt><dd>{report.details}</dd></>}</dl>
      {report.status === "pending" && <div className="moderation-actions">
        <Button size="sm" variant="outline" disabled={workingId === report.id} onClick={() => void decide(report.id, "dismiss")}>Dismiss report</Button>
        <Button size="sm" variant="outline" disabled={workingId === report.id || !report.announcementId} onClick={() => void decide(report.id, "remove_post")}>Verify & remove post</Button>
        <label className="moderation-suspension">Suspend for <select className="input" value={suspensionDays} onChange={(event) => setSuspensionDays(Number(event.target.value))}><option value={1}>1 day</option><option value={7}>7 days</option><option value={30}>30 days</option><option value={90}>90 days</option><option value={365}>365 days</option></select></label>
        <Button size="sm" disabled={workingId === report.id || !report.reportedUserId} onClick={() => void decide(report.id, "suspend")}>Verify & suspend</Button>
        <Button size="sm" variant="danger" disabled={workingId === report.id || !report.reportedUserId} onClick={() => void decide(report.id, "terminate")}>Verify & terminate</Button>
      </div>}
    </Card>)}</div> : <EmptyState title="No reports yet" description="New Board reports will appear here for appointed moderators." />}
  </div>;
}

function AnnouncementCard({ post, canReport, canEdit, onOpenMedia, onReport, onPin, onEdit, onDelete }: { post: Announcement; canReport: boolean; canEdit: boolean; onOpenMedia: (media: AnnouncementMedia) => void; onReport: () => void; onPin: () => void; onEdit: () => void; onDelete: () => void }) {
  const [menu, setMenu] = useState(false);
  return <Card className="announcement-card">
    <div className="announcement-card-top"><Badge>{post.category}</Badge><div className="menu-wrap"><button className="icon-btn" aria-label={`Options for ${post.title}`} aria-expanded={menu} onClick={() => setMenu(!menu)}><Ellipsis size={18} /></button>{menu && <div className="action-menu">{canReport && <button onClick={() => { onReport(); setMenu(false); }}><Flag size={14} />Report this post</button>}<button onClick={() => { onPin(); setMenu(false); }}><Pin size={14} />{post.pinned ? "Unpin post" : "Pin for everyone"}</button>{canEdit && <><button onClick={() => { onEdit(); setMenu(false); }}><Pencil size={14} />Edit post</button><button className="danger-menu" onClick={() => { onDelete(); setMenu(false); }}><Trash2 size={14} />Delete post</button></>}</div>}</div></div>
    <h3>{post.title}</h3>
    {post.content && <p className="announcement-copy">{post.content}</p>}
    {Boolean(post.media?.length) && <div className="announcement-media-grid">{post.media?.filter((media) => media.url).map((media) => <button type="button" className="announcement-media-thumb" key={media.path} aria-label={`View ${media.type}: ${media.name}`} onClick={() => onOpenMedia(media)}>{media.type === "video" ? <><video src={media.url} preload="metadata" muted playsInline /><span className="announcement-video-badge"><Play size={15} /> Video</span></> : <img src={media.url} alt={media.name || post.title} />}</button>)}</div>}
    <div className="announcement-card-footer"><div className="author-line"><Avatar initials={post.initials} size="sm" /><div><b>{post.author}</b><small>{formatDate(post.date)}</small></div></div>{post.pinned && <span className="pinned-label"><Pin size={12} /> Pinned</span>}</div>
    <CommentSection target="announcement" targetId={post.id} />
  </Card>;
}

export function PackagesPage() {
  const { packages, setPackages, members, currentUser, notify } = useApp();
  const [filter, setFilter] = useState("All");
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<PackageItem | null>(null);
  const [form, setForm] = useState({ name: "", platform: "Shopee", courier: "", tracking: "", recipient: "" });
  const filtered = packages.filter((item) => (filter === "All" || item.status === filter) && `${item.name} ${item.recipient} ${item.platform} ${item.tracking}`.toLowerCase().includes(search.toLowerCase()));
  const counts = ["Expected", "Arrived", "Received", "Claimed"].map((status) => ({ status, count: packages.filter((item) => item.status === status).length }));
  const submit = (event: FormEvent) => { event.preventDefault(); if (!form.name.trim() || !form.tracking.trim() || !form.recipient) return; setPackages((old) => [{ ...form, id: crypto.randomUUID(), registeredBy: currentUser.name, registeredById: currentUser.id, status: "Expected", image: "" }, ...old]); setOpen(false); setForm({ name: "", platform: "Shopee", courier: "", tracking: "", recipient: "" }); notify("Package logged — we'll keep an eye out"); };
  return <div className="page-stack">
    <PageTitle eyebrow="A LITTLE SOMETHING ON THE WAY" title="PackagePal" description="Keep deliveries out of the mystery pile. Everyone knows what's arrived." action={<Button onClick={() => setOpen(true)}><Plus size={17} /> Log a package</Button>} />
    <div className="stats-grid">{counts.map(({ status, count }) => <Card key={status} className="stat-card"><span className={`stat-icon stat-${status.toLowerCase()}`}><Package size={18} /></span><div><small>{status}</small><strong>{count}</strong></div><span className="stat-hint">{status === "Arrived" ? "Ready to collect" : status === "Expected" ? "On the way" : "This month"}</span></Card>)}</div>
    <Card className="list-toolbar"><SearchBox value={search} onChange={setSearch} placeholder="Search packages or people" /><FilterPills options={["All", "Expected", "Arrived", "Received", "Claimed"]} value={filter} onChange={setFilter} /></Card>
    {filtered.length ? <div className="package-grid">{filtered.map((item) => <Card key={item.id} className="package-card" onClick={() => setSelected(item)}>{item.image ? <img className="package-image" src={item.image} alt={item.name} /> : <div className="package-image package-image-empty"><Package size={24} /></div>}<div className="package-card-body"><div className="package-topline"><span className="platform-label">{item.platform}</span><Badge>{item.status}</Badge></div><h3>{item.name}</h3><p className="package-recipient">For <b>{item.recipient}</b></p><div className="package-meta"><span><Package size={13} />{item.courier}</span><span>{item.tracking}</span></div><div className="package-footer"><span>Added by {item.registeredBy}</span><button className="text-link" onClick={(event) => { event.stopPropagation(); setPackages((old) => old.map((p) => p.id === item.id ? { ...p, status: p.status === "Expected" ? "Arrived" : p.status === "Arrived" ? "Received" : p.status === "Received" ? "Claimed" : "Expected", receivedBy: p.status === "Arrived" ? currentUser.name : p.receivedBy, receivedDate: p.status === "Arrived" ? new Date().toISOString() : p.receivedDate } : p)); notify("Package updated"); }}>{item.status === "Expected" ? "Mark arrived" : item.status === "Arrived" ? "Mark received" : item.status === "Received" ? "Mark claimed" : "Update"} <ArrowRight size={13} /></button></div></div></Card>)}</div> : <EmptyState title="No packages found" description="Try another search or log a new delivery." />}
    <Modal open={open} onClose={() => setOpen(false)} title="Log a package" description="A quick heads-up helps parcels find their way home."><Form onSubmit={submit} className="form-stack"><Field label="Package name">{textInput({ placeholder: "Package name", required: true, value: form.name, onChange: (e) => setForm({ ...form, name: e.target.value }) })}</Field><div className="field-row"><Field label="Shopping platform"><select className="input" value={form.platform} onChange={(e) => setForm({ ...form, platform: e.target.value })}>{["Lazada", "Shopee", "Pinduoduo", "TikTok", "Other"].map((x) => <option key={x}>{x}</option>)}</select></Field><Field label="Courier"><select className="input" value={form.courier} onChange={(e) => setForm({ ...form, courier: e.target.value })}><option value="" disabled>Select a courier</option>{["J&T Express", "Flash Express", "Ninja Van", "LBC", "Other"].map((x) => <option key={x}>{x}</option>)}</select></Field></div><Field label="Tracking number">{textInput({ placeholder: "Enter the tracking number", required: true, value: form.tracking, onChange: (e) => setForm({ ...form, tracking: e.target.value }) })}</Field><Field label="Who is it for?"><select className="input" value={form.recipient} required onChange={(e) => setForm({ ...form, recipient: e.target.value })}><option value="" disabled>Select a household member</option>{members.map((member) => <option key={member.id}>{member.name}</option>)}</select></Field><ModalActions><Button variant="outline" type="button" onClick={() => setOpen(false)}>Cancel</Button><Button type="submit">Add package</Button></ModalActions></Form></Modal>
    <Modal open={!!selected} onClose={() => setSelected(null)} title="Package details"><div className="detail-layout">{selected && <>{selected.image ? <img src={selected.image} alt="" className="detail-image" /> : <div className="detail-image detail-image-empty"><Package size={24} /></div>}<div><Badge>{selected.status}</Badge><h3>{selected.name}</h3><p>{selected.platform} · {selected.courier}</p><dl className="detail-list"><dt>Tracking</dt><dd>{selected.tracking}</dd><dt>Recipient</dt><dd>{selected.recipient}</dd><dt>Logged by</dt><dd>{selected.registeredBy}</dd><dt>Received by</dt><dd>{selected.receivedBy || "Not received yet"}</dd><dt>Received date</dt><dd>{formatDate(selected.receivedDate) || "—"}</dd></dl></div></>}</div></Modal>
  </div>;
}

function BillDueSoon({ due, status }: { due: string; status: Bill["status"] }) {
  const days = status === "Upcoming" ? daysUntilDue(due) : null;
  if (days === null || days < 0 || days > 3) return null;
  const label = days === 0 ? "Due today" : days === 1 ? "Due tomorrow" : `Due in ${days} days`;
  return <span className="bill-due-soon"><Clock3 size={12} /> {label}</span>;
}

export function BillsPage() {
  const { bills, setBills, members, payments, currentUser, recordPayment, notify } = useApp();
  const [category, setCategory] = useState("All");
  const [status, setStatus] = useState("All");
  const [sortBy, setSortBy] = useState("due");
  const [search, setSearch] = useState("");
  const [modal, setModal] = useState<"add" | "edit" | "payment" | "history" | null>(null);
  const [selected, setSelected] = useState<Bill | null>(null);
  const [form, setForm] = useState({ title: "", category: "Rent", amount: "", due: "", responsible: currentUser.name, note: "" });
  const [paidBy, setPaidBy] = useState(currentUser.name);
  const [paymentMethod, setPaymentMethod] = useState("Bank transfer");
  const categories = ["All", "Rent", "WiFi / Internet", "Electricity", "Water", "Other"];
  const filtered = bills.filter((bill) => (category === "All" || bill.category === category) && (status === "All" || bill.status === status) && `${bill.title} ${bill.responsible}`.toLowerCase().includes(search.toLowerCase())).sort((a, b) => sortBy === "amount-desc" ? b.amount - a.amount : sortBy === "amount-asc" ? a.amount - b.amount : new Date(a.due).getTime() - new Date(b.due).getTime());
  const upcoming = bills.filter((b) => b.status === "Upcoming").reduce((sum, b) => sum + b.amount, 0);
  const overdue = bills.filter((b) => b.status === "Overdue").reduce((sum, b) => sum + b.amount, 0);
  const currentMonth = new Date().toISOString().slice(0, 7);
  const monthPayments = payments.filter((payment) => payment.paidAt.startsWith(currentMonth));
  const paid = monthPayments.reduce((sum, payment) => sum + payment.amount, 0);
  const openAdd = (bill?: Bill) => {
    if (bill) { setSelected(bill); setForm({ title: bill.title, category: bill.category, amount: String(bill.amount), due: bill.due, responsible: bill.responsible, note: bill.note || "" }); setModal("edit"); }
    else { setSelected(null); setForm({ title: "", category: "Rent", amount: "", due: "", responsible: currentUser.name, note: "" }); setModal("add"); }
  };
  const submitBill = (event: FormEvent) => {
    event.preventDefault();
    const amount = Number(form.amount);
    if (!form.title.trim() || !amount || !form.due) return;
    if (modal === "edit" && selected) setBills((old) => old.map((b) => b.id === selected.id ? { ...b, ...form, amount } : b));
    else setBills((old) => [{ ...form, id: crypto.randomUUID(), amount, status: "Upcoming", createdBy: currentUser.id }, ...old]);
    notify(modal === "edit" ? "Bill updated" : "Bill added");
    setModal(null);
  };
  const submitPayment = async (event: FormEvent) => {
    event.preventDefault();
    if (!selected) return;
    try {
      await recordPayment(selected.id, paidBy, paymentMethod);
      setModal(null);
      notify("Payment recorded");
    } catch (error) {
      notify(error instanceof Error ? error.message : "The payment could not be recorded.", "error");
    }
  };
  return <div className="page-stack">
    <PageTitle eyebrow="NO SURPRISES, JUST SHARED RESPONSIBILITY" title="DueBuddy" description="Keep household costs clear, fair, and easy to stay on top of." action={<Button onClick={() => openAdd()}><Plus size={17} /> Add a bill</Button>} />
    <div className="bill-stats">
      <Card className="bill-stat bill-stat-due"><span className="bill-stat-icon"><CalendarDays size={18} /></span><small>Total upcoming bills</small><strong>{formatPeso(upcoming)}</strong><span>{bills.filter((b) => b.status === "Upcoming").length} bills to plan for</span></Card>
      <Card className="bill-stat bill-stat-overdue"><span className="bill-stat-icon"><TriangleAlert size={18} /></span><small>Overdue</small><strong>{formatPeso(overdue)}</strong><span>{bills.filter((b) => b.status === "Overdue").length} bills need attention</span></Card>
      <Card className="bill-stat bill-stat-paid"><span className="bill-stat-icon"><Check size={18} /></span><small>Paid this month</small><strong>{formatPeso(paid)}</strong><span>{monthPayments.length} payments recorded</span></Card>
    </div>
    <Card className="list-toolbar bill-toolbar"><SearchBox value={search} onChange={setSearch} placeholder="Search bills or members" /><div className="filter-stack"><label className="sort-control"><ArrowDownUp size={13} /><span>Sort by</span><select value={sortBy} onChange={(event) => setSortBy(event.target.value)} aria-label="Sort bills"><option value="due">Due date</option><option value="amount-desc">Amount: high to low</option><option value="amount-asc">Amount: low to high</option></select></label><FilterPills options={categories} value={category} onChange={setCategory} /><FilterPills options={["All", "Upcoming", "Paid", "Overdue"]} value={status} onChange={setStatus} /></div></Card>
    <div className="bill-list">{filtered.length ? filtered.map((bill) => <Card className="bill-row" key={bill.id}><div className={`bill-category-icon bill-cat-${bill.category.split(" ")[0].toLowerCase()}`}>{bill.category === "Rent" ? "⌂" : bill.category === "Electricity" ? "ϟ" : bill.category === "Water" ? "◌" : bill.category.startsWith("WiFi") ? "⌁" : "✳"}</div><div className="bill-main"><div className="bill-title-line"><h3>{bill.title}</h3><BillDueSoon due={bill.due} status={bill.status} /><Badge>{bill.status}</Badge></div><p>{bill.category}{bill.note ? ` · ${bill.note}` : ""}</p><div className="bill-meta"><span><CalendarDays size={13} /> Due {formatDate(bill.due)}</span><span><Users size={13} /> {bill.responsible}</span></div></div><strong className="bill-amount">{formatPeso(bill.amount)}</strong><div className="bill-actions"><button className="icon-btn" title="Edit bill" onClick={() => openAdd(bill)}><Pencil size={16} /></button>{bill.status !== "Paid" && <Button size="sm" variant="soft" onClick={() => { setSelected(bill); setPaidBy(currentUser.name); setPaymentMethod("Bank transfer"); setModal("payment"); }}>Record payment</Button>}</div></Card>) : <EmptyState title="No bills match" description="Try a different search or add a new household bill." action={<Button size="sm" onClick={() => openAdd()}>Add a bill</Button>} />}</div>
    <div className="payment-history-link"><span><Clock3 size={16} /> Payments help everyone stay on the same page.</span><button className="text-link" onClick={() => setModal("history")}>View payment history <ArrowRight size={14} /></button></div>
    <Modal open={modal === "add" || modal === "edit"} onClose={() => setModal(null)} title={modal === "edit" ? "Edit bill" : "Add a household bill"} description="Add the details your housemates need to plan ahead."><Form onSubmit={submitBill} className="form-stack"><Field label="Bill name">{textInput({ placeholder: "Bill name", required: true, value: form.title, onChange: (e) => setForm({ ...form, title: e.target.value }) })}</Field><div className="field-row"><Field label="Category"><select className="input" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>{categories.slice(1).map((x) => <option key={x}>{x}</option>)}</select></Field><Field label="Amount (₱)">{textInput({ type: "number", min: 1, placeholder: "0", required: true, value: form.amount, onChange: (e) => setForm({ ...form, amount: e.target.value }) })}</Field></div><div className="field-row"><Field label="Due date">{textInput({ type: "date", required: true, value: form.due, onChange: (e) => setForm({ ...form, due: e.target.value }) })}</Field><Field label="Responsible member"><select className="input" value={form.responsible} onChange={(e) => setForm({ ...form, responsible: e.target.value })}>{["Everyone", ...members.map((member) => member.name)].map((name) => <option key={name}>{name}</option>)}</select></Field></div><Field label="Note (optional)">{textInput({ placeholder: "Add a helpful detail", value: form.note, onChange: (e) => setForm({ ...form, note: e.target.value }) })}</Field><ModalActions><Button variant="outline" type="button" onClick={() => setModal(null)}>Cancel</Button><Button type="submit">{modal === "edit" ? "Save changes" : "Add bill"}</Button></ModalActions></Form></Modal>
    <Modal open={modal === "payment"} onClose={() => setModal(null)} title="Record a payment" description="Keep a simple record for the whole household."><Form onSubmit={submitPayment} className="form-stack"><div className="payment-confirm"><span className="bill-category-icon bill-cat-rent"><WalletCards size={20} /></span><div><b>{selected?.title}</b><small>{selected ? formatPeso(selected.amount) : ""} · Due {selected ? formatDate(selected.due) : ""}</small></div></div><Field label="Paid by"><select className="input" value={paidBy} onChange={(event) => setPaidBy(event.target.value)}>{members.map((member) => <option key={member.id}>{member.name}</option>)}</select></Field><Field label="Payment method"><select className="input" value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)}><option>Bank transfer</option><option>Cash</option><option>GCash</option><option>Maya</option></select></Field><ModalActions><Button variant="outline" type="button" onClick={() => setModal(null)}>Cancel</Button><Button type="submit"><Check size={16} /> Confirm payment</Button></ModalActions></Form></Modal>
    <Modal open={modal === "history"} onClose={() => setModal(null)} title="Payment history" description="A clear record of what your household has settled." placement="right"><div className="history-list">{payments.map((payment) => <div className="history-row" key={payment.id}><span className="history-check"><Check size={15} /></span><div><b>{payment.billTitle}</b><small>{payment.paidBy} · {payment.method} · {formatDate(payment.paidAt)}</small></div><strong>{formatPeso(payment.amount)}</strong></div>)}{!payments.length && <EmptyState title="No payments recorded" description="Payments your household records will show here." />}</div><ModalActions><Button variant="outline" onClick={() => setModal(null)}>Done</Button></ModalActions></Modal>
  </div>;
}

export function LostFoundPage() {
  const { foundItems, setFoundItems, currentUser, uploadImage, notify } = useApp();
  const [filter, setFilter] = useState("All");
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [image, setImage] = useState("");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [form, setForm] = useState({ title: "", description: "", type: "Lost", location: "", category: "Personal items" });
  const filters = ["All", "Lost", "Found", "Claimed", "Resolved"];
  const closeForm = () => { setOpen(false); setImage(""); setImageFile(null); };
  const filtered = foundItems.filter((item) => (filter === "All" || item.type === filter) && `${item.title} ${item.description} ${item.location}`.toLowerCase().includes(search.toLowerCase()));
  const submit = async (event: FormEvent) => { event.preventDefault(); if (!form.title.trim() || !form.location.trim()) return; try { const storedImage = imageFile ? await uploadImage(imageFile) : null; setFoundItems((old) => [{ ...form, id: crypto.randomUUID(), type: form.type as FoundItem["type"], reporter: currentUser.name, reporterId: currentUser.id, date: new Date().toISOString(), image: storedImage?.url || "", imagePath: storedImage?.path }, ...old]); setOpen(false); setImage(""); setImageFile(null); setForm({ title: "", description: "", type: "Lost", location: "", category: "Personal items" }); notify("Your item has been added to Lost & Found"); } catch (error) { notify(error instanceof Error ? error.message : "The item could not be saved.", "error"); } };
  const upload = (file?: File) => { if (!file) return; if (!file.type.startsWith("image/")) { notify("Please choose an image file", "error"); return; } setImageFile(file); const reader = new FileReader(); reader.onload = () => setImage(String(reader.result)); reader.onerror = () => notify("The image could not be previewed", "error"); reader.readAsDataURL(file); };
  return <div className="page-stack">
    <PageTitle eyebrow="THINGS FIND THEIR WAY HOME" title="Lost & Found" description="A little help from your housemates can make someone's day." action={<Button onClick={() => setOpen(true)}><Plus size={17} /> Report an item</Button>} />
    <Card className="list-toolbar"><SearchBox value={search} onChange={setSearch} placeholder="Search items, places, people" /><FilterPills options={filters} value={filter} onChange={setFilter} /></Card>
    {filtered.length ? <div className="found-grid">{filtered.map((item) => <Card className="found-card" key={item.id}>
      {item.image && <div className="found-image-wrap"><img src={item.image} alt={item.title} /><Badge className="found-status">{item.type}</Badge><button className="found-like" aria-label="Save item" onClick={() => notify("Item saved for later", "info")}><Heart size={16} /></button></div>}
      <div className="found-card-body"><div className="found-card-heading"><div className="found-category">{item.category}</div>{!item.image && <div className="found-card-actions"><Badge>{item.type}</Badge><button className="found-like" aria-label="Save item" onClick={() => notify("Item saved for later", "info")}><Heart size={16} /></button></div>}</div><h3>{item.title}</h3><p>{item.description}</p><div className="found-location"><MapPin size={14} />{item.location}</div><div className="found-footer"><div className="author-line"><Avatar initials={item.reporter.split(" ").map((n) => n[0]).join("")} size="sm" /><div><b>{item.reporter}</b><small>{formatDate(item.date)}</small></div></div>{item.type !== "Resolved" && item.type !== "Claimed" && <button className="text-link" onClick={() => { setFoundItems((old) => old.map((x) => x.id === item.id ? { ...x, type: item.type === "Lost" ? "Found" : "Claimed" } : x)); notify(item.type === "Lost" ? "Item marked as found" : "Item marked as claimed"); }}>{item.type === "Lost" ? "I found it" : "Claim item"} <ArrowRight size={13} /></button>}</div>
        <CommentSection target="lost_found" targetId={item.id} />
      </div>
    </Card>)}</div> : <EmptyState title="No items found" description="Try another search or report the first item." action={<Button size="sm" onClick={() => setOpen(true)}>Report an item</Button>} />}
    <Modal open={open} onClose={closeForm} title="Report an item" description="Add a few details so your housemates can help."><Form onSubmit={submit} className="form-stack"><Field label="Item name">{textInput({ placeholder: "e.g. Silver keychain", required: true, value: form.title, onChange: (e) => setForm({ ...form, title: e.target.value }) })}</Field><Field label="Description"><textarea className="textarea" rows={3} placeholder="Any details that might help identify it?" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field><div className="field-row"><Field label="Item type"><select className="input" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}><option>Lost</option><option>Found</option></select></Field><Field label="Category"><select className="input" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>{["Personal items", "Keys", "Accessories", "Electronics", "Clothing", "Other"].map((x) => <option key={x}>{x}</option>)}</select></Field></div><Field label="Where was it lost or found?">{textInput({ placeholder: "e.g. Shared kitchen", required: true, value: form.location, onChange: (e) => setForm({ ...form, location: e.target.value }) })}</Field><Field label="Photo (optional)"><label className="upload-box">{image ? <img src={image} alt="Preview" /> : <><ImagePlus size={20} /><span>Add a photo</span><small>JPG, PNG or WEBP</small></>}<input type="file" accept="image/*" onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ""; }} /></label>{image && <button type="button" className="text-link remove-image" onClick={() => { setImage(""); setImageFile(null); }}>Remove photo</button>}</Field><ModalActions><Button variant="outline" type="button" onClick={closeForm}>Cancel</Button><Button type="submit">Share item</Button></ModalActions></Form></Modal>
  </div>;
}

export function HelpiesPage() {
  const { alerts, setAlerts, createHelpiesRequest, currentUser, members, notify } = useApp();
  const [params, setParams] = useSearchParams();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState("Medical");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const requestLock = useRef(false);
  const lastQuickRequest = useRef<{ type: string; at: number } | null>(null);
  useEffect(() => { if (params.get("trigger")) { setOpen(true); setParams({}, { replace: true }); } }, [params, setParams]);
  const active = alerts.filter((alert) => alert.status === "Active");
  const resolved = alerts.filter((alert) => alert.status === "Resolved");
  const submitRequest = async (type: string, urgency: "normal" | "emergency", details = "") => {
    if (requestLock.current) return;
    const last = lastQuickRequest.current;
    if (last?.type === type && Date.now() - last.at < 5000) {
      notify("That request was just sent. Please wait a moment before sending it again.", "info");
      return;
    }
    requestLock.current = true;
    setSubmitting(true);
    try {
      const requestType = urgency === "normal" ? "General assistance" : "General Emergency";
      await createHelpiesRequest(requestType, details.trim() || type, urgency);
      lastQuickRequest.current = { type, at: Date.now() };
      if (urgency === "emergency") setOpen(false);
      setMessage("");
      notify(urgency === "emergency" ? "Emergency request sent. Your household has been alerted." : "Help request sent to your household.", "success");
    } catch (error) {
      notify(error instanceof Error ? error.message : "The request could not be sent.", "error");
    } finally {
      requestLock.current = false;
      setSubmitting(false);
    }
  };
  const trigger = (event: FormEvent) => {
    event.preventDefault();
    void submitRequest(kind, "emergency", message.trim() || `I need help with a ${kind.toLowerCase()} emergency. Please check in.`);
  };
  const acknowledge = (alert: Alert) => {
    setAlerts((old) => old.map((item) => item.id === alert.id && !item.acknowledgements.includes(currentUser.name) ? { ...item, acknowledgements: [...item.acknowledgements, currentUser.name] } : item));
    notify("Your housemates know you're safe");
  };
  return <div className="page-stack">
    <PageTitle eyebrow="LOOKING OUT FOR EACH OTHER" title="Helpies" description="A safe home is one where asking for help feels simple." />
    <div className="safety-hero"><div className="safety-copy"><span className="safety-kicker"><ShieldCheck size={15} /> YOUR HOUSEHOLD SAFETY</span><h2>{active.length ? "Your household has an active alert" : "You're in a safe space."}</h2><p>{active.length ? `${active.length} active request${active.length > 1 ? "s" : ""} need attention from your household.` : "If something doesn't feel right, help is only a tap away."}</p><div className="safety-members"><div className="avatar-stack">{members.slice(0, 4).map((member) => <Avatar key={member.id} initials={member.initials} color={member.color} size="sm" />)}</div><span>{members.length} people looking out for each other</span></div></div><div className="sos-orbit"><span className="sos-ring ring-one" /><span className="sos-ring ring-two" /><button className="sos-trigger" disabled={submitting} onClick={() => setOpen(true)}><Siren size={24} /><b>EMERGENCY SOS</b><small>Immediate household alert</small></button></div><div className="safety-footer"><span><span className="online-dot" /> Household members are notified</span><span>Emergency services: <a href="tel:911">911</a></span></div></div>
    <section className="section-block quick-help-section" aria-labelledby="quick-help-title"><div className="section-heading"><div><div className="section-kicker">ONE-TAP REQUESTS</div><h2 id="quick-help-title">What do you need?</h2></div></div><div className="quick-help-grid">{[
      { label: "I need help.", urgency: "normal" as const, icon: Users },
      { label: "I'm not feeling well.", urgency: "normal" as const, icon: Heart },
      { label: "I need someone to assist me.", urgency: "normal" as const, icon: HandHelping },
      { label: "I need immediate assistance.", urgency: "emergency" as const, icon: Siren },
      { label: "I have an emergency.", urgency: "emergency" as const, icon: TriangleAlert },
    ].map(({ label, urgency, icon: Icon }) => <button type="button" className={`quick-help-option ${urgency === "emergency" ? "quick-help-emergency" : ""}`} key={label} disabled={submitting} onClick={() => void submitRequest(label, urgency)}><span className="quick-help-icon"><Icon size={18} /></span><span><b>{label}</b><small>{urgency === "emergency" ? "Emergency alert" : "Normal assistance"}</small></span><ArrowRight size={15} /></button>)}</div></section>
    <section className="section-block"><div className="section-heading"><div><div className="section-kicker">NEEDS ATTENTION</div><h2>Active alerts <span className="number-pill">{active.length}</span></h2></div></div>
      {active.length ? <div className="alert-list">{active.map((alert) => <Card className={`alert-card ${alert.urgency === "normal" ? "alert-normal" : "alert-emergency"}`} key={alert.id}><div className="alert-severity"><span className="alert-pulse" /><Badge>Active</Badge><span className="alert-type-label">{alert.type}</span><span className={`alert-urgency-label ${alert.urgency === "normal" ? "" : "is-emergency"}`}>{alert.urgency === "normal" ? "Normal assistance" : "Emergency"}</span><span className="alert-time"><Clock3 size={13} />{formatDate(alert.date)}</span></div><h3>{alert.message}</h3><div className="alert-reported">Raised by <b>{alert.reporter}</b> · {alert.acknowledgements.length} of {members.length} have acknowledged</div><div className="ack-row"><div className="avatar-stack">{alert.acknowledgements.map((name) => { const person = members.find((m) => m.name === name); return <Avatar key={name} initials={person?.initials || name.split(" ").map((x) => x[0]).join("")} color={person?.color} size="sm" />; })}<span className="ack-count">{Math.max(0, members.length - alert.acknowledgements.length)} left</span></div><div className="alert-buttons">{!alert.acknowledgements.includes(currentUser.name) && <Button variant="soft" size="sm" onClick={() => acknowledge(alert)}><Check size={14} /> I'm safe</Button>}<Button variant="outline" size="sm" onClick={() => { setAlerts((old) => old.map((item) => item.id === alert.id ? { ...item, status: "Resolved" } : item)); notify("Request marked as resolved", "info"); }}>Resolve request</Button></div></div></Card>)}</div> : <Card className="safe-empty"><span className="safe-check"><Check size={19} /></span><div><b>No active requests</b><p>Everyone is safe. If someone asks for help, it will show up here.</p></div></Card>}
    </section>
    <section className="section-block"><div className="section-heading"><div><div className="section-kicker">A RECORD OF LOOKING OUT</div><h2>Recent emergency history</h2></div><span className="count-label">{resolved.length} resolved</span></div><Card className="history-alert-list">{resolved.map((alert) => <div className="resolved-alert-row" key={alert.id}><div className="resolved-icon"><Check size={16} /></div><div className="resolved-copy"><div><b>{alert.type} alert</b><Badge>Resolved</Badge></div><p>{alert.message}</p><small>Raised by {alert.reporter} · {alert.date}</small></div><span className="acknowledged-count"><Users size={14} /> {alert.acknowledgements.length}/5 safe</span></div>)}</Card></section>
    <div className="emergency-note"><Siren size={17} /><span>In immediate danger? Contact emergency services at <a href="tel:911">911</a> first.</span></div>
    <Modal open={open} onClose={() => { if (!submitting) setOpen(false); }} title="Send a safety alert?" description="Your household will be notified right away."><Form onSubmit={trigger} className="form-stack"><div className="sos-modal-warning"><TriangleAlert size={18} /><span>Use SOS for urgent situations where you need your household's help.</span></div><Field label="What kind of emergency?"><select className="input" value={kind} onChange={(e) => setKind(e.target.value)}>{["Medical", "Security", "Fire / Hazard", "Utility", "General Emergency"].map((x) => <option key={x}>{x}</option>)}</select></Field><Field label="What happened, and where are you?" hint="If someone is hurt or in immediate danger, say so and describe the help you need."><textarea className="textarea" rows={3} maxLength={1000} placeholder="Example: I fell near the laundry room and hurt my ankle. Can someone come help me?" value={message} onChange={(e) => setMessage(e.target.value)} /></Field><div className="sos-confirm-copy"><Users size={15} /> All {Math.max(0, members.length - 1)} other household members will be notified.</div><ModalActions><Button variant="outline" type="button" disabled={submitting} onClick={() => setOpen(false)}>Cancel</Button><Button variant="danger" type="submit" disabled={submitting}><Siren size={16} />{submitting ? "Sending alert…" : "Confirm SOS"}</Button></ModalActions></Form></Modal>
  </div>;
}

function NotificationPreferenceToggle({ title, description, checked, disabled, onChange }: { title: string; description: string; checked: boolean; disabled: boolean; onChange: (checked: boolean) => void }) {
  return <label className={`notification-preference-row${disabled ? " is-saving" : ""}`}>
    <span><b>{title}</b><small>{description}</small></span>
    <input className="notification-switch" type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} />
  </label>;
}

function NotificationPermissionControl() {
  const { notify } = useApp();
  const [permission, setPermission] = useState<"checking" | "granted" | "prompt" | "denied" | "unsupported">("checking");
  const [requesting, setRequesting] = useState(false);

  const refreshPermission = useCallback(async () => {
    try {
      if (Capacitor.isNativePlatform()) {
        const [local, push] = await Promise.all([
          LocalNotifications.checkPermissions(),
          PushNotifications.checkPermissions(),
        ]);
        const states = [local.display, push.receive];
        setPermission(states.every((state) => state === "granted") ? "granted" : states.includes("denied") ? "denied" : "prompt");
        return;
      }
      if (!("Notification" in window)) {
        setPermission("unsupported");
        return;
      }
      setPermission(Notification.permission === "default" ? "prompt" : Notification.permission);
    } catch {
      setPermission("unsupported");
    }
  }, []);

  useEffect(() => { void refreshPermission(); }, [refreshPermission]);

  const requestPermission = async () => {
    setRequesting(true);
    try {
      if (Capacitor.isNativePlatform()) {
        const [local, push] = await Promise.all([
          LocalNotifications.checkPermissions(),
          PushNotifications.checkPermissions(),
        ]);
        if (local.display !== "granted") await LocalNotifications.requestPermissions();
        if (push.receive !== "granted") await PushNotifications.requestPermissions();
      } else if ("Notification" in window && Notification.permission !== "granted") {
        await Notification.requestPermission();
      }
    } catch (error) {
      notify(error instanceof Error ? error.message : "Notification permission could not be requested.", "error");
    } finally {
      await refreshPermission();
      setRequesting(false);
    }
  };

  const status = permission === "granted" ? "Allowed" : permission === "denied" ? "Blocked" : permission === "prompt" ? "Not enabled" : permission === "unsupported" ? "Unavailable" : "Checking…";
  return <div className="notification-permission-panel">
    <span className="notification-permission-icon"><Bell size={17} /></span>
    <div className="notification-permission-copy"><div><b>Device permission</b><span className={`notification-permission-status is-${permission}`}>{status}</span></div><small>{permission === "denied" ? "Notifications are blocked by your device. Allow them in system settings." : permission === "granted" ? "Dormies can deliver notifications to this device." : permission === "unsupported" ? "This device or browser does not support notifications." : "Allow device notifications so important household updates can reach you."}</small></div>
    {permission !== "granted" && permission !== "unsupported" && <Button variant="outline" size="sm" disabled={requesting || permission === "checking"} onClick={() => void requestPermission()}>{requesting ? "Checking…" : permission === "denied" ? "Try again" : "Allow"}</Button>}
  </div>;
}

export function ProfilePage() {
  const { currentUser, currentHousehold, members, updateProfile, changeMemberRole, removeHouseholdMember, leaveHousehold, rotateInvite, changePassword, signOut, notify, notificationPreferences, updateNotificationPreferences } = useApp();
  const navigate = useNavigate();
  const [modal, setModal] = useState<"profile" | "password" | "leave" | "logout" | "invite" | null>(null);
  const [memberToRemove, setMemberToRemove] = useState<Member | null>(null);
  const [firstName, setFirstName] = useState(currentUser.firstName || currentUser.name);
  const [middleName, setMiddleName] = useState(currentUser.middleName || "");
  const [lastName, setLastName] = useState(currentUser.lastName || "");
  const [email, setEmail] = useState(currentUser.email);
  const [inviteCode, setInviteCode] = useState(currentHousehold?.inviteCode || "");
  const [copied, setCopied] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingNotificationPreferences, setSavingNotificationPreferences] = useState(false);
  const canManage = currentUser.role === "Owner" || currentUser.role === "Admin";
  const owner = members.find((member) => member.role === "Owner");
  const profileFullName = [currentUser.firstName, currentUser.middleName, currentUser.lastName].filter(Boolean).join(" ") || currentUser.name;
  useEffect(() => setInviteCode(currentHousehold?.inviteCode || ""), [currentHousehold]);
  const openProfileEditor = () => { setFirstName(currentUser.firstName || currentUser.name); setMiddleName(currentUser.middleName || ""); setLastName(currentUser.lastName || ""); setEmail(currentUser.email); setModal("profile"); };
  const saveProfile = async (event: FormEvent) => { event.preventDefault(); try { await updateProfile({ firstName, middleName, lastName }, email); setModal(null); notify("Profile updated"); } catch (error) { notify(error instanceof Error ? error.message : "The profile could not be updated.", "error"); } };
  const saveNotificationPreference = async (key: keyof NotificationPreferences, enabled: boolean) => {
    setSavingNotificationPreferences(true);
    try {
      await updateNotificationPreferences({ [key]: enabled });
      notify("Notification preference saved.", "info");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not save notification preferences.", "error");
    } finally {
      setSavingNotificationPreferences(false);
    }
  };
  const savePassword = async (event: FormEvent) => { event.preventDefault(); if (password !== confirmPassword) { notify("The passwords do not match.", "error"); return; } try { await changePassword(password); setModal(null); setPassword(""); setConfirmPassword(""); notify("Password updated"); } catch (error) { notify(error instanceof Error ? error.message : "The password could not be updated.", "error"); } };
  const copyInvite = () => { if (!inviteCode) return; void navigator.clipboard.writeText(inviteCode).then(() => { setCopied(true); notify("Invitation code copied"); }).catch(() => notify("Could not copy the invitation code.", "error")); };
  const generateInvite = async () => { try { const next = await rotateInvite(); setInviteCode(next); setCopied(false); notify("Invitation code updated"); } catch (error) { notify(error instanceof Error ? error.message : "The invitation code could not be updated.", "error"); } };
  const confirmRemoveMember = async () => {
    if (!memberToRemove) return;
    try {
      await removeHouseholdMember(memberToRemove.id);
      notify(`${memberToRemove.name} was removed from the household.`);
      setMemberToRemove(null);
    } catch (error) {
      notify(error instanceof Error ? error.message : "The member could not be removed.", "error");
    }
  };
  return <div className="page-stack">
    <PageTitle eyebrow="MAKE YOURSELF AT HOME" title="Profile & settings" description="Your space, your details, your household." />
    <div className="profile-layout"><div className="profile-main">
      <Card className="profile-card"><div className="profile-card-head"><div className="profile-identity"><Avatar initials={currentUser.initials} color={currentUser.color} size="lg" /><div><h2>{profileFullName}</h2><p>{currentUser.email}</p><Badge>{currentUser.role}</Badge></div></div><Button variant="outline" size="sm" onClick={openProfileEditor}><Pencil size={14} /> Edit profile</Button></div><div className="profile-detail-grid"><div><small>FIRST NAME</small><b>{currentUser.firstName || currentUser.name}</b></div><div><small>MIDDLE NAME</small><b>{currentUser.middleName || "Not provided"}</b></div><div><small>LAST NAME</small><b>{currentUser.lastName || "Not provided"}</b></div><div><small>HOUSEHOLD ROLE</small><b>{currentUser.role}</b></div><div><small>HOUSEHOLD</small><b>{currentHousehold?.name || "Not set"}</b></div><div><small>EMAIL ADDRESS</small><b>{currentUser.email}</b></div></div></Card>
      <Card className="notification-preferences-card">
        <div className="card-title-row"><div><h2>Notifications</h2><p>Choose which household updates reach your inbox and device.</p></div><span className="notification-heading-icon"><Bell size={18} aria-hidden="true" /></span></div>
        <NotificationPermissionControl />
        <div className="notification-preference-list">
          <NotificationPreferenceToggle title="Board updates" description="New household posts and announcements" checked={notificationPreferences.board} disabled={savingNotificationPreferences} onChange={(enabled) => void saveNotificationPreference("board", enabled)} />
          <NotificationPreferenceToggle title="PackagePal" description="New delivery and package updates" checked={notificationPreferences.packages} disabled={savingNotificationPreferences} onChange={(enabled) => void saveNotificationPreference("packages", enabled)} />
          <NotificationPreferenceToggle title="DueBuddy bills" description="Upcoming bill reminders and due-date updates" checked={notificationPreferences.bills} disabled={savingNotificationPreferences} onChange={(enabled) => void saveNotificationPreference("bills", enabled)} />
          <NotificationPreferenceToggle title="Lost & Found" description="New lost or found item updates" checked={notificationPreferences.lostFound} disabled={savingNotificationPreferences} onChange={(enabled) => void saveNotificationPreference("lostFound", enabled)} />
          <NotificationPreferenceToggle title="Helpies" description="Household assistance requests and emergency alerts" checked={notificationPreferences.helpies} disabled={savingNotificationPreferences} onChange={(enabled) => void saveNotificationPreference("helpies", enabled)} />
        </div>
        <div className="notification-sound-section"><div className="section-kicker">SOUND</div>
          <div className="notification-preference-list">
            <NotificationPreferenceToggle title="Routine notification sounds" description="Board, PackagePal, DueBuddy, and other updates" checked={notificationPreferences.routineSound} disabled={savingNotificationPreferences} onChange={(enabled) => void saveNotificationPreference("routineSound", enabled)} />
            <NotificationPreferenceToggle title="Emergency Helpies sound" description="Play the distinct alert tone for emergency requests" checked={notificationPreferences.emergencySound} disabled={savingNotificationPreferences} onChange={(enabled) => void saveNotificationPreference("emergencySound", enabled)} />
          </div>
          <p className="notification-preference-note">Your phone’s notification, silent, and Do Not Disturb settings can still override these preferences.</p>
        </div>
      </Card>
      <Card className="members-card"><div className="card-title-row"><div><h2>Household members <span className="member-count">{members.length}</span></h2><p>People who make this place home.</p></div>{canManage && <Button variant="outline" size="sm" onClick={() => setModal("invite")}><Plus size={14} /> Invite member</Button>}</div>{members.length ? <div className="members-list">{members.map((member) => <div className="member-row" key={member.id}><Avatar initials={member.initials} color={member.color} /><div className="member-info"><b>{member.name}{member.id === currentUser.id && <span className="you-tag">You</span>}</b><small>{member.email}</small></div>{canManage && member.id !== currentUser.id ? <><select aria-label={`Role for ${member.name}`} className="role-select" value={member.role} onChange={(event) => { const role = event.target.value as typeof member.role; void changeMemberRole(member.id, role).then(() => notify(`${member.name}'s role updated`)).catch((error: unknown) => notify(error instanceof Error ? error.message : "Could not update the member role.", "error")); }}><option>Admin</option><option>Member</option>{currentUser.role === "Owner" && <option>Owner</option>}</select>{member.role !== "Owner" && <MemberActionsMenu memberName={member.name} onRemove={() => setMemberToRemove(member)} />}</> : <Badge>{member.role}</Badge>}</div>)}</div> : <EmptyState title="No household members yet" description="Invite people you live with to share this space." />}{!canManage && <div className="member-permission-note"><ShieldCheck size={15} /> Only an Owner or Admin can invite members or update roles.</div>}</Card>
    </div><aside className="profile-side">
      <Card className="household-details-card"><div className="house-card-icon">⌂</div><div className="section-kicker">YOUR SHARED HOME</div><h2>{currentHousehold?.name || "No household selected"}</h2><p>{currentHousehold?.address || "Create a household or join with an invitation code."}</p><div className="household-facts"><span><Users size={15} /> {members.length} members</span>{currentHousehold?.address && <span><MapPin size={15} /> {currentHousehold.address}</span>}</div><div className="household-owner">{owner ? <><Avatar initials={owner.initials} color={owner.color} size="sm" /><span>{owner.name}</span><Badge>Owner</Badge></> : <span>Household owner not available</span>}</div>{currentHousehold && <button className="invite-code-row" onClick={() => setModal("invite")}><div><small>INVITE CODE</small><b>{canManage ? inviteCode || "Unavailable" : "••••••"}</b></div><span>{canManage ? "Manage" : "Ask an admin"}</span></button>}</Card>
      <Card className="settings-card"><h3>Account settings</h3><button onClick={() => setModal("password")}><span className="settings-icon"><ShieldCheck size={16} /></span><span><b>Change password</b><small>Update your login details</small></span><ChevronRight size={16} /></button><button onClick={() => setModal("leave")}><span className="settings-icon"><DoorOpen size={16} /></span><span><b>Leave household</b><small>Leave before joining or creating another one</small></span><ChevronRight size={16} /></button><button className="logout-setting" onClick={() => setModal("logout")}><span className="settings-icon"><X size={16} /></span><span><b>Log out</b><small>Sign out of Dormies</small></span><ChevronRight size={16} /></button></Card>
      {canManage && <Card className="admin-note"><span className="admin-note-icon"><ShieldCheck size={17} /></span><div><b>{currentUser.role} controls</b><p>You can manage the invite code and household member roles.</p></div></Card>}
    </aside></div>
    <Modal open={modal === "profile"} onClose={() => setModal(null)} title="Edit your profile"><Form onSubmit={saveProfile} className="form-stack"><Field label="Last name">{textInput({ required: true, autoComplete: "family-name", value: lastName, onChange: (e) => setLastName(e.target.value) })}</Field><Field label="First name">{textInput({ required: true, autoComplete: "given-name", value: firstName, onChange: (e) => setFirstName(e.target.value) })}</Field><Field label="Middle name (optional)">{textInput({ autoComplete: "additional-name", value: middleName, onChange: (e) => setMiddleName(e.target.value) })}</Field><Field label="Email address">{textInput({ type: "email", required: true, value: email, onChange: (e) => setEmail(e.target.value) })}</Field><ModalActions><Button variant="outline" type="button" onClick={() => setModal(null)}>Cancel</Button><Button type="submit">Save changes</Button></ModalActions></Form></Modal>
    <Modal open={modal === "password"} onClose={() => setModal(null)} title="Change password" description="Choose a new password for your account."><Form onSubmit={savePassword} className="form-stack"><Field label="New password">{textInput({ type: "password", required: true, minLength: 8, value: password, onChange: (event) => setPassword(event.target.value) })}</Field><Field label="Confirm new password">{textInput({ type: "password", required: true, minLength: 8, value: confirmPassword, onChange: (event) => setConfirmPassword(event.target.value) })}</Field><ModalActions><Button variant="outline" type="button" onClick={() => setModal(null)}>Cancel</Button><Button type="submit">Update password</Button></ModalActions></Form></Modal>
    <Modal open={modal === "invite"} onClose={() => setModal(null)} title={canManage ? "Invite someone home" : "Household invitation"} description={canManage ? "Share this code with someone you trust." : "Ask an Owner or Admin for the current invitation code."}><div className="invite-code-panel"><span>YOUR HOUSEHOLD CODE</span><strong>{canManage ? inviteCode || "Loading…" : "••••••"}</strong><small>Anyone with this code can join your household.</small></div>{canManage && inviteCode && <div className="invite-qr-share"><InviteQrCode code={inviteCode} size={160} /><div><b>Scan to join</b><p>Have a housemate open Dormies → Household → Join household → Scan QR code.</p></div></div>}{canManage && <div className="invite-actions"><Button variant="outline" onClick={copyInvite}>{copied ? <Check size={15} /> : <FileText size={15} />}{copied ? "Copied" : "Copy code"}</Button><Button variant="soft" onClick={() => void generateInvite()}>Generate new code</Button></div>}<ModalActions><Button variant="outline" onClick={() => setModal(null)}>Done</Button></ModalActions></Modal>
    <Modal open={modal === "leave"} onClose={() => setModal(null)} title="Leave this household?" description="You’ll lose access to this household’s shared information."><div className="confirm-box"><TriangleAlert size={19} /><p>This action can’t be undone. You can rejoin if an Owner or Admin invites you again.</p></div><ModalActions><Button variant="outline" onClick={() => setModal(null)}>Stay here</Button><Button variant="danger" onClick={() => { void leaveHousehold().then(() => { setModal(null); notify("You left the household.", "info"); navigate("/app/household"); }).catch((error: unknown) => notify(error instanceof Error ? error.message : "Could not leave the household.", "error")); }}>Leave household</Button></ModalActions></Modal>
    <Modal open={modal === "logout"} onClose={() => setModal(null)} title="Log out of Dormies?" description="You can sign in again whenever you need."><ModalActions><Button variant="outline" onClick={() => setModal(null)}>Cancel</Button><Button variant="danger" onClick={() => { void signOut().then(() => navigate("/welcome")).catch((error: unknown) => notify(error instanceof Error ? error.message : "Could not sign out.", "error")); }}>Log out</Button></ModalActions></Modal>
    <Modal open={Boolean(memberToRemove)} onClose={() => setMemberToRemove(null)} title="Remove household member?" description="They’ll lose access to this household’s shared space."><div className="form-stack"><p className="confirm-copy"><b>{memberToRemove?.name}</b> will be removed from {currentHousehold?.name || "the household"} and can rejoin with a valid invitation code.</p><ModalActions><Button variant="outline" onClick={() => setMemberToRemove(null)}>Cancel</Button><Button variant="danger" onClick={() => void confirmRemoveMember()}>Remove member</Button></ModalActions></div></Modal>
  </div>;
}

function MemberActionsMenu({ memberName, onRemove }: { memberName: string; onRemove: () => void }) {
  const [menu, setMenu] = useState(false);
  return <div className="menu-wrap member-menu-wrap"><button className="icon-btn" aria-label={`Options for ${memberName}`} aria-expanded={menu} onClick={() => setMenu(!menu)}><Ellipsis size={18} /></button>{menu && <div className="action-menu"><button className="danger-menu" onClick={() => { onRemove(); setMenu(false); }}><Trash2 size={14} />Remove member</button></div>}</div>;
}

export function HouseholdPage() {
  const { currentHousehold, households, members, currentUser, createHousehold, deleteHousehold, joinHousehold, rotateInvite, notify } = useApp();
  const [code, setCode] = useState("");
  const [qrOpen, setQrOpen] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [joiningFromQr, setJoiningFromQr] = useState(false);
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [tab, setTab] = useState("My household");
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirmation, setDeleteConfirmation] = useState("");
  const [deletingHousehold, setDeletingHousehold] = useState(false);
  const canManage = currentUser.role === "Owner" || currentUser.role === "Admin";
  const hasHousehold = Boolean(currentHousehold);
  const canAddHousehold = households.length < 2;
  const tabs = canAddHousehold ? ["My household", "Create household", "Join household"] : ["My household"];
  const create = (event: FormEvent) => { event.preventDefault(); if (!name.trim() || !address.trim()) return; void createHousehold(name, address).then(() => { notify(`${name} is ready to call home`); setTab("My household"); setName(""); setAddress(""); }).catch((error: unknown) => notify(error instanceof Error ? error.message : "The household could not be created.", "error")); };
  const joinWithCode = (inviteCode: string) => {
    if (inviteCode.length !== 6 || joiningFromQr) return;
    setJoiningFromQr(true);
    void joinHousehold(inviteCode).then(() => {
      notify("You joined the household.");
      setTab("My household");
      setCode("");
      setScannerOpen(false);
    }).catch((error: unknown) => notify(error instanceof Error ? error.message : "The invitation code could not be joined.", "error"))
      .finally(() => setJoiningFromQr(false));
  };
  const join = (event: FormEvent) => { event.preventDefault(); joinWithCode(code); };
  const onQrDetected = (detected: string) => { setScannerOpen(false); setCode(detected); joinWithCode(detected); };
  const generateInvite = async () => { try { await rotateInvite(); notify("Invitation code updated"); } catch (error) { notify(error instanceof Error ? error.message : "The invitation code could not be updated.", "error"); } };
  const confirmDelete = async () => {
    if (!currentHousehold || deleteConfirmation.trim() !== currentHousehold.name) return;
    setDeletingHousehold(true);
    try {
      await deleteHousehold();
      setDeleteOpen(false);
      setDeleteConfirmation("");
      setTab("My household");
      notify("Household deleted. You can now create or join another household.", "info");
    } catch (error) {
      notify(error instanceof Error ? error.message : "The household could not be deleted.", "error");
    } finally {
      setDeletingHousehold(false);
    }
  };
  return <div className="page-stack"><PageTitle eyebrow="A PLACE THAT FEELS LIKE YOURS" title="Your household" description="Set up a shared space and make home work better for everyone." /><div className="setup-tabs"><FilterPills options={tabs} value={tab} onChange={setTab} /></div>
    {tab === "My household" && (hasHousehold ? <div className="household-setup-grid"><Card className="household-setup-card setup-house"><span className="setup-large-icon">⌂</span><div className="section-kicker">CURRENT HOUSEHOLD</div><h2>{currentHousehold?.name}</h2><p>{currentHousehold?.address}</p><div className="setup-house-meta"><span><Users size={15} /> {members.length} members</span><Badge>{currentUser.role}</Badge></div><div className="setup-members">{members.slice(0, 4).map((member) => <Avatar key={member.id} initials={member.initials} color={member.color} />)}{members.length > 4 && <span>+{members.length - 4}</span>}</div><div className="setup-form-note"><ShieldCheck size={16} /> {canAddHousehold ? `You can join or create one more household (${households.length}/2).` : "You’re in the maximum of two households. Leave one before joining or creating another."}</div></Card><Card className="household-setup-card invite-management"><div className="invite-icon"><FileText size={18} /></div><h3>Invitation code</h3><p>{canManage ? "Share this six-character code privately with someone who lives with you." : "Ask an Owner or Admin to share the current invitation code with you."}</p><div className="invite-code-inline"><strong>{canManage ? currentHousehold?.inviteCode || "Unavailable" : "••••••"}</strong>{canManage && currentHousehold?.inviteCode && <span className="invite-code-inline-actions"><Button size="sm" variant="outline" onClick={() => setQrOpen(true)}><QrCode size={14} /> QR</Button><Button size="sm" variant="outline" onClick={() => { void navigator.clipboard.writeText(currentHousehold.inviteCode).then(() => notify("Invitation code copied")).catch(() => notify("Could not copy the invitation code.", "error")); }}><FileText size={14} /> Copy</Button></span>}</div>{canManage ? <div className="invite-management-links"><button className="text-link" onClick={() => setQrOpen(true)}>Show QR code <QrCode size={14} /></button><button className="text-link" onClick={() => void generateInvite()}>Generate a new code <ArrowRight size={14} /></button></div> : <span className="role-help-note">Only Owners and Admins can manage invitation codes.</span>}</Card></div> : <Card className="household-empty"><EmptyState title="You're not part of a household yet" description="Create a shared space or enter an invitation code from someone you live with." action={<div className="household-empty-actions"><Button size="sm" onClick={() => setTab("Create household")}>Create a household</Button><Button size="sm" variant="outline" onClick={() => setTab("Join household")}>Join with a code</Button></div>} /></Card>)}
    {tab === "My household" && hasHousehold && currentUser.role === "Owner" && <Card className="household-danger-card"><div><h3>Delete household</h3><p>Permanently remove this household and its shared information. All members will be able to create or join another household.</p></div><Button variant="danger" size="sm" onClick={() => { setDeleteConfirmation(""); setDeleteOpen(true); }}><Trash2 size={14} /> Delete household</Button></Card>}
    {tab === "Create household" && <Card className="setup-form-card"><div className="setup-step">01 <span>NEW BEGINNINGS</span></div><h2>Create a household</h2><p>Start a shared space for the people you live with.</p><Form onSubmit={create} className="form-stack setup-form"><Field label="Household name" hint="Pick a name your household will recognize.">{textInput({ required: true, placeholder: "Household name", value: name, onChange: (e) => setName(e.target.value) })}</Field><Field label="Address / unit details">{textInput({ required: true, placeholder: "Address or unit details", value: address, onChange: (e) => setAddress(e.target.value) })}</Field><div className="setup-form-note"><ShieldCheck size={16} /> You'll become the Owner and can invite housemates.</div><Button type="submit">Create household <ArrowRight size={16} /></Button></Form></Card>}
    {tab === "Join household" && <Card className="setup-form-card"><div className="setup-step">02 <span>COME ON IN</span></div><h2>Join a household</h2><p>Enter the invitation code shared by an Owner or Admin, or scan their QR code.</p><Form onSubmit={join} className="form-stack setup-form"><Field label="Six-character invite code" hint={`${code.length}/6 characters`}><input className="input invite-input" maxLength={6} required value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))} placeholder="ABC123" /></Field>{code.length > 0 && code.length < 6 && <div className="inline-validation">Invitation codes contain six characters.</div>}{code.length === 6 && <div className="inline-success"><Check size={15} /> Code format is valid.</div>}<div className="join-actions"><Button type="submit" disabled={code.length !== 6 || joiningFromQr}>{joiningFromQr ? "Joining…" : "Join household"} <ArrowRight size={16} /></Button><Button type="button" variant="outline" onClick={() => setScannerOpen(true)} disabled={joiningFromQr}><ScanLine size={16} /> Scan QR code</Button></div></Form></Card>}
    <Modal open={qrOpen} onClose={() => setQrOpen(false)} title="Join by QR code" description={`Share this code for ${currentHousehold?.name || "your household"}. Anyone who scans it can join instantly.`}>
      <div className="invite-qr-share invite-qr-share-centered">
        <InviteQrCode code={currentHousehold?.inviteCode || ""} size={212} />
        <p>Housemates can open Dormies → Household → Join household → Scan QR code.</p>
      </div>
      <ModalActions>
        <Button variant="soft" onClick={() => setQrOpen(false)}><Check size={15} /> Done</Button>
      </ModalActions>
    </Modal>
    <InviteQrScanner open={scannerOpen} onClose={() => setScannerOpen(false)} onDetected={onQrDetected} />
    <Modal open={deleteOpen} onClose={() => { if (!deletingHousehold) { setDeleteOpen(false); setDeleteConfirmation(""); } }} title="Permanently delete household?" description="This action cannot be undone."><div className="form-stack"><div className="household-delete-warning"><TriangleAlert size={18} /><p>This deletes <b>{currentHousehold?.name}</b>, all household members, shared records, and uploaded photos. Every former member can then create or join another household.</p></div><Field label="Type the household name to confirm">{textInput({ autoComplete: "off", value: deleteConfirmation, onChange: (event) => setDeleteConfirmation(event.target.value) })}</Field><ModalActions><Button variant="outline" type="button" disabled={deletingHousehold} onClick={() => { setDeleteOpen(false); setDeleteConfirmation(""); }}>Cancel</Button><Button variant="danger" type="button" disabled={deletingHousehold || deleteConfirmation.trim() !== currentHousehold?.name} onClick={() => void confirmDelete()}>{deletingHousehold ? "Deleting…" : "Delete household"}</Button></ModalActions></div></Modal>
  </div>;
}

const loginSchema = z.object({ email: z.string().email("Enter a valid email address."), password: z.string().min(8, "Use at least 8 characters.") });
const signupSchema = z.object({
  lastName: z.string().trim().min(1, "Enter your last name."),
  firstName: z.string().trim().min(1, "Enter your first name."),
  middleName: z.string().trim().optional(),
  email: z.string().email("Enter a valid email address."),
  password: z.string().min(8, "Use at least 8 characters."),
});
type LoginValues = z.infer<typeof loginSchema>;
type SignupValues = z.infer<typeof signupSchema>;

function AuthFrame({ children }: { children: React.ReactNode }) {
  return <div className="auth-page auth-page-simple"><div className="auth-main"><Link className="brand auth-brand" to="/welcome"><BrandLogo /></Link>{children}<footer className="auth-footer"><nav className="auth-legal-links" aria-label="Legal documents"><Link to="/terms-of-use">Terms of Use</Link><Link to="/privacy-policy">Privacy Policy</Link></nav><span>© {new Date().getFullYear()} Dormies</span></footer></div></div>;
}

function LandingPage() {
  const isIos = Capacitor.getPlatform() === "ios" || isIosDevice();
  return <div className="landing-page">
    <a className="landing-skip-link" href="#landing-main">Skip to content</a>
    <header className="landing-header">
      <Link className="landing-brand" to="/welcome" aria-label="Dormies home"><BrandLogo /></Link>
      <nav className="landing-nav" aria-label="Main navigation">
        <a href="#features">Features</a>
        {!isIos && <a href="#how-to-download">How it works</a>}
      </nav>
      <div className="landing-header-actions">
        <Link className="landing-login" to="/login">Log in</Link>
        <Link className="landing-signup" to="/signup">Sign up</Link>
        {!isIos && <a className="landing-download" href={apkDownloadPath} download="Dormies.apk"><ArrowDownToLine size={17} /> Download</a>}
      </div>
    </header>

    <main id="landing-main">
      <section className="landing-hero" aria-labelledby="landing-title">
        <div className="landing-hero-copy">
          <div className="landing-eyebrow"><span /> A LITTLE MORE AT HOME</div>
          <h1 id="landing-title">Shared living,<br /><em>made simpler.</em></h1>
          <p>Keep household updates, shared bills, deliveries, and everyday details in one place.</p>
          <div className="landing-hero-actions">
            {isIos
              ? <Link className="landing-cta" to="/login">Use Dormies on the web</Link>
              : <a className="landing-cta" href={apkDownloadPath} download="Dormies.apk"><ArrowDownToLine size={19} /> Download the APK</a>}
            <Link className="landing-secondary" to="/signup">Create an account <ArrowRight size={17} /></Link>
          </div>
          <p className="landing-login-prompt">{isIos ? "The iOS app is coming soon. Use Dormies in Safari for now." : <>Already use Dormies? <Link to="/login">Log in</Link></>}</p>
        </div>
        <div className="landing-hero-art" aria-label="A preview of Dormies household features">
          <div className="landing-art-glow" />
          <article className="landing-feature-preview">
            <div className="landing-preview-heading">
              <span className="landing-preview-icon"><DoorOpen size={19} /></span>
              <span><small>YOUR SHARED HOME</small><strong>Everyone in the loop.</strong></span>
              <span className="landing-preview-check"><Check size={17} /></span>
            </div>
            <div className="landing-preview-row"><span className="landing-preview-row-icon preview-board"><FileText size={17} /></span><span><strong>The Board</strong><small>Household updates</small></span><ArrowRight size={15} /></div>
            <div className="landing-preview-row"><span className="landing-preview-row-icon preview-bills"><CircleDollarSign size={17} /></span><span><strong>DueBuddy</strong><small>Shared bills</small></span><ArrowRight size={15} /></div>
            <div className="landing-preview-row"><span className="landing-preview-row-icon preview-packages"><Package size={17} /></span><span><strong>PackagePal</strong><small>Deliveries</small></span><ArrowRight size={15} /></div>
          </article>
          <div className="landing-float-card landing-float-left"><span><Users size={19} /></span><div><small>HOUSEHOLD</small><strong>Better together</strong></div></div>
          <div className="landing-float-card landing-float-right"><span><ShieldCheck size={19} /></span><div><small>HELPIES</small><strong>Look out for each other</strong></div></div>
          <div className="landing-art-caption">Everyday home life, a little more in sync.</div>
        </div>
      </section>

      <section className="landing-features" id="features" aria-labelledby="features-title">
        <div className="landing-section-heading">
          <div className="landing-eyebrow"><span /> MADE FOR SHARED HOMES</div>
          <h2 id="features-title">The little things at home,<br /><em>all in one place.</em></h2>
          <p>Less chasing things down. More room for the good parts of living together.</p>
        </div>
        <div className="landing-feature-grid">
          {landingFeatures.map(({ icon: Icon, title, description }) => <article className="landing-feature-card" key={title}>
            <span className="landing-feature-icon"><Icon size={21} /></span>
            <h3>{title}</h3>
            <p>{description}</p>
          </article>)}
        </div>
      </section>

      <section className="landing-install" id={isIos ? "ios-app" : "how-to-download"} aria-labelledby="install-title">
        <div className="landing-install-copy">
          <div className="landing-eyebrow"><span /> {isIos ? "IOS APP" : "GET STARTED"}</div>
          <h2 id="install-title">{isIos ? <>The iOS app is<br /><em>coming soon.</em></> : <>Bring your household<br /><em>onto the same page.</em></>}</h2>
          <p>{isIos ? "Until the iOS app is available, you can use Dormies right now in Safari." : "Download Dormies for Android, install it, then sign in or create your account to get started."}</p>
          {isIos
            ? <Link className="landing-cta landing-install-cta" to="/login">Open Dormies in Safari</Link>
            : <a className="landing-cta landing-install-cta" href={apkDownloadPath} download="Dormies.apk"><ArrowDownToLine size={19} /> Download Dormies.apk</a>}
        </div>
        <ol className="landing-install-steps">
          {isIos ? <>
            <li><span>01</span><div><strong>Open the web app</strong><p>Use Safari to sign in or create your Dormies account.</p></div></li>
            <li><span>02</span><div><strong>Keep using Dormies</strong><p>Your household updates, shared bills, and deliveries are available on the web.</p></div></li>
            <li><span>03</span><div><strong>Get the iOS app later</strong><p>We’ll add an App Store download here once the iOS app is published.</p></div></li>
          </> : <>
            <li><span>01</span><div><strong>Download the APK</strong><p>Tap the download button to save Dormies.apk to your device.</p></div></li>
            <li><span>02</span><div><strong>Allow installation</strong><p>Open the downloaded file and follow Android's prompts to install.</p></div></li>
            <li><span>03</span><div><strong>Sign in or sign up</strong><p>Open Dormies and log in, or create an account to begin.</p></div></li>
          </>}
        </ol>
      </section>
    </main>

    <footer className="landing-footer">
      <div className="landing-footer-main">
        <Link className="landing-brand" to="/welcome" aria-label="Dormies home"><BrandLogo /></Link>
        <p>Make shared living a little simpler.</p>
        <nav aria-label="Legal documents"><Link to="/terms-of-use">Terms of Use</Link><Link to="/privacy-policy">Privacy Policy</Link></nav>
      </div>
      <div className="landing-footer-bottom"><span>© {new Date().getFullYear()} Dormies</span><a href="#landing-main">Back to top ↑</a></div>
    </footer>
  </div>;
}

// The mobile app keeps its own welcome screen. The download-focused landing
// page is only for the website.
function NativeWelcomePage() {
  const navigate = useNavigate();
  return <main className="welcome-screen">
    <section className="welcome-card" aria-labelledby="welcome-title">
      <Link className="welcome-brand" to="/welcome" aria-label="Dormies home"><BrandLogo /></Link>
      <div className="welcome-copy">
        <div className="eyebrow">WELCOME TO DORMIES</div>
        <h1 id="welcome-title">A little more<br /><em>at home.</em></h1>
        <p>Make shared living simpler, from household bills to everyday updates.</p>
      </div>
      <div className="welcome-actions">
        <Button onClick={() => navigate("/signup")} className="welcome-cta">Get started <ArrowRight size={17} /></Button>
        <Button variant="outline" onClick={() => navigate("/login")} className="welcome-login">Sign in</Button>
      </div>
      <nav className="welcome-legal-links" aria-label="Legal documents"><Link to="/terms-of-use">Terms of Use</Link><Link to="/privacy-policy">Privacy Policy</Link></nav>
    </section>
  </main>;
}

export function WelcomePage() {
  return Capacitor.isNativePlatform() ? <NativeWelcomePage /> : <LandingPage />;
}

export function LoginPage() {
  const navigate = useNavigate();
  const { notify, signIn } = useApp();
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const { register, handleSubmit, formState: { errors } } = useForm<LoginValues>({ resolver: zodResolver(loginSchema), defaultValues: { email: "", password: "" } });
  const onSubmit = async (values: LoginValues) => { setLoading(true); try { await signIn(values.email, values.password); navigate("/app/home"); } catch (error) { notify(error instanceof Error ? error.message : "Could not sign in.", "error"); } finally { setLoading(false); } };
  return <AuthFrame><div className="auth-form-wrap"><div className="auth-form-heading"><div className="eyebrow">GOOD TO HAVE YOU BACK</div><h1>Welcome home.</h1><p>Sign in to pick up where you left off.</p></div><form className="form-stack auth-form" onSubmit={handleSubmit(onSubmit)} noValidate><Field label="Email address" error={errors.email?.message}>{textInput({ type: "email", placeholder: "you@example.com", autoComplete: "email", ...register("email") })}</Field><Field label="Password" error={errors.password?.message}><div className="password-wrap">{textInput({ type: showPassword ? "text" : "password", placeholder: "Your password", autoComplete: "current-password", ...register("password") })}<button type="button" className="password-toggle" onClick={() => setShowPassword(!showPassword)}>{showPassword ? "Hide" : "Show"}</button></div></Field><div className="auth-options"><label className="check-label"><input type="checkbox" defaultChecked /> <span>Remember me</span></label><Link to="/forgot-password">Forgot password?</Link></div><Button type="submit" className="auth-submit" disabled={loading}>{loading ? <><span className="spinner" /> Signing you in...</> : <>Sign in <ArrowRight size={16} /></>}</Button><p className="auth-switch">New to Dormies? <Link to="/signup">Create an account</Link></p></form></div></AuthFrame>;
}

export function SignupPage() {
  const navigate = useNavigate();
  const { notify, signUp } = useApp();
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const { register, handleSubmit, formState: { errors } } = useForm<SignupValues>({ resolver: zodResolver(signupSchema) });
  const onSubmit = async (values: SignupValues) => {
    setLoading(true);
    try {
    const signedIn = await signUp({ firstName: values.firstName, middleName: values.middleName || "", lastName: values.lastName }, values.email, values.password);
      if (signedIn) navigate("/app/household");
      else { notify("Account created. Check your email to confirm it, then sign in.", "info"); navigate("/login"); }
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not create your account.", "error");
    } finally {
      setLoading(false);
    }
  };
  return <AuthFrame><div className="auth-form-wrap auth-form-signup"><div className="auth-form-heading"><div className="eyebrow">MAKE ROOM FOR BETTER SHARED LIVING</div><h1>Come on in.</h1><p>Let's get the basics out of the way.</p></div><form className="form-stack auth-form" onSubmit={handleSubmit(onSubmit)} noValidate>
    <Field label="Last name" error={errors.lastName?.message}>{textInput({ placeholder: "Last name", autoComplete: "family-name", ...register("lastName") })}</Field>
    <Field label="First name" error={errors.firstName?.message}>{textInput({ placeholder: "First name", autoComplete: "given-name", ...register("firstName") })}</Field>
    <Field label="Middle name (optional)">{textInput({ placeholder: "Middle name", autoComplete: "additional-name", ...register("middleName") })}</Field>
    <Field label="Email address" error={errors.email?.message}>{textInput({ type: "email", placeholder: "you@example.com", autoComplete: "email", ...register("email") })}</Field>
    <Field label="Create a password" hint="At least 8 characters" error={errors.password?.message}><div className="password-wrap">{textInput({ type: showPassword ? "text" : "password", placeholder: "Choose something secure", autoComplete: "new-password", ...register("password") })}<button type="button" className="password-toggle" onClick={() => setShowPassword(!showPassword)}>{showPassword ? "Hide" : "Show"}</button></div></Field>
    <label className="check-label terms-label"><input type="checkbox" required /> <span>I agree to the <Link to="/terms-of-use">Terms of Use</Link> and <Link to="/privacy-policy">Privacy Policy</Link>.</span></label><Button type="submit" className="auth-submit" disabled={loading}>{loading ? <><span className="spinner" /> Creating your account...</> : <>Create account <ArrowRight size={16} /></>}</Button><p className="auth-switch">Already part of the household? <Link to="/login">Sign in</Link></p></form></div></AuthFrame>;
}

export function ForgotPasswordPage() {
  const [done, setDone] = useState(false);
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const { resetPassword } = useApp();
  const [loading, setLoading] = useState(false);
  const send = async (event: FormEvent) => { event.preventDefault(); const parsed = z.string().email().safeParse(email); if (!parsed.success) { setError("Enter a valid email address."); return; } setError(""); setLoading(true); try { await resetPassword(email); setDone(true); } catch (resetError) { setError(resetError instanceof Error ? resetError.message : "Could not send a reset link."); } finally { setLoading(false); } };
  return <AuthFrame><div className="auth-form-wrap"><div className="auth-form-heading"><div className="eyebrow">NO WORRIES, IT HAPPENS</div><h1>Let's get you back in.</h1><p>Enter your email and we'll send a reset link your way.</p></div>{done ? <div className="reset-success"><span><Check size={19} /></span><h3>Check your inbox</h3><p>If an account exists for <b>{email}</b>, Supabase has sent a password reset link.</p><Link to="/login" className="text-link">Back to sign in <ArrowRight size={15} /></Link></div> : <form className="form-stack auth-form" onSubmit={send} noValidate><Field label="Email address" error={error}>{textInput({ type: "email", placeholder: "you@example.com", value: email, onChange: (e) => setEmail(e.target.value) })}</Field><Button className="auth-submit" type="submit" disabled={loading}>{loading ? "Sending…" : <>Send reset link <ArrowRight size={16} /></>}</Button><p className="auth-switch"><Link to="/login">← Back to sign in</Link></p></form>}</div></AuthFrame>;
}

export function ResetPasswordPage() {
  const navigate = useNavigate();
  const { changePassword, notify } = useApp();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (password !== confirmPassword) { notify("The passwords do not match.", "error"); return; }
    setLoading(true);
    try {
      await changePassword(password);
      notify("Your password has been updated.");
      navigate("/");
    } catch (error) {
      notify(error instanceof Error ? error.message : "The password could not be updated.", "error");
    } finally {
      setLoading(false);
    }
  };
  return <AuthFrame><div className="auth-form-wrap"><div className="auth-form-heading"><div className="eyebrow">SECURE YOUR ACCOUNT</div><h1>Choose a new password.</h1><p>Use at least eight characters.</p></div><Form onSubmit={submit} className="form-stack auth-form"><Field label="New password">{textInput({ type: "password", required: true, minLength: 8, autoComplete: "new-password", value: password, onChange: (event) => setPassword(event.target.value) })}</Field><Field label="Confirm new password">{textInput({ type: "password", required: true, minLength: 8, autoComplete: "new-password", value: confirmPassword, onChange: (event) => setConfirmPassword(event.target.value) })}</Field><Button className="auth-submit" type="submit" disabled={loading}>{loading ? "Updating…" : "Update password"}</Button></Form></div></AuthFrame>;
}
