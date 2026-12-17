import type { FormEvent, ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { X, Check, AlertCircle, Info } from "lucide-react";

const dormiesLogo = new URL("./img/logo.png", import.meta.url).href;

export function BrandLogo({ className = "" }: { className?: string }) {
  return <img className={`brand-logo ${className}`} src={dormiesLogo} alt="Dormies" />;
}

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "outline" | "ghost" | "danger" | "soft"; size?: "sm" | "md" };
export function Button({ children, variant = "primary", size = "md", className = "", ...props }: ButtonProps) {
  return <button className={`btn btn-${variant} ${size === "sm" ? "btn-sm" : ""} ${className}`} {...props}>{children}</button>;
}

export function Card({ children, className = "", ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={`card ${className}`} {...props}>{children}</div>;
}

const badgeStyles: Record<string, string> = {
  Expected: "badge-blue", Arrived: "badge-amber", Received: "badge-green", Claimed: "badge-gray",
  Upcoming: "badge-blue", Paid: "badge-green", Overdue: "badge-red",
  Lost: "badge-red", Found: "badge-green", Resolved: "badge-gray", Active: "badge-red",
  Urgent: "badge-red", Maintenance: "badge-amber", Social: "badge-purple",
  General: "badge-gray", Events: "badge-blue", Owner: "badge-green", Admin: "badge-purple", Member: "badge-gray",
};
export function Badge({ children, className = "" }: { children: ReactNode; className?: string }) {
  const value = String(children);
  return <span className={`badge ${badgeStyles[value] || "badge-gray"} ${className}`}>{children}</span>;
}

export function Avatar({ initials, color = "bg-[#DCE9DF]", size = "md" }: { initials: string; color?: string; size?: "sm" | "md" | "lg" }) {
  return <div className={`avatar ${color} avatar-${size}`} aria-label={initials}>{initials}</div>;
}

export function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: ReactNode }) {
  return <label className="field"><span className="field-label">{label}</span>{children}{error ? <span className="field-error">{error}</span> : hint ? <span className="field-hint">{hint}</span> : null}</label>;
}

export const inputClass = "input";

export function Modal({ open, onClose, title, description, children, size = "md", placement = "center" }: { open: boolean; onClose: () => void; title: string; description?: string; children: ReactNode; size?: "md" | "lg"; placement?: "center" | "right" }) {
  return <Dialog.Root open={open} onOpenChange={(nextOpen) => { if (!nextOpen) onClose(); }}>
    <Dialog.Portal>
      <Dialog.Overlay className="modal-backdrop" />
      <Dialog.Content className={`modal modal-${size} ${placement === "right" ? "modal-drawer" : ""}`}>
        <header className="modal-header"><div><Dialog.Title className="modal-title">{title}</Dialog.Title>{description && <Dialog.Description className="modal-description">{description}</Dialog.Description>}</div><Dialog.Close asChild><button className="icon-btn" aria-label="Close dialog"><X size={18} /></button></Dialog.Close></header>
        <div className="modal-body">{children}</div>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}

export function ModalActions({ children }: { children: ReactNode }) { return <div className="modal-actions">{children}</div>; }

export function Toast({ message, type = "success", onClose }: { message: string; type?: "success" | "error" | "info"; onClose: () => void }) {
  const Icon = type === "error" ? AlertCircle : type === "info" ? Info : Check;
  return <div className={`toast toast-${type}`} role="status"><Icon size={17} /><span>{message}</span><button onClick={onClose} aria-label="Dismiss notification"><X size={15} /></button></div>;
}

export function PageTitle({ eyebrow, title, description, action }: { eyebrow?: string; title: string; description?: string; action?: ReactNode }) {
  return <div className="page-title-row"><div>{eyebrow && <div className="eyebrow">{eyebrow}</div>}<h1>{title}</h1>{description && <p>{description}</p>}</div>{action && <div className="page-title-action">{action}</div>}</div>;
}

export function EmptyState({ title, description, action }: { title: string; description: string; action?: ReactNode }) {
  return <div className="empty-state"><span className="empty-mark">✳</span><strong>{title}</strong><p>{description}</p>{action}</div>;
}

export function SearchBox({ value, onChange, placeholder = "Search..." }: { value: string; onChange: (value: string) => void; placeholder?: string }) {
  return <div className="searchbox"><span className="search-symbol">⌕</span><input aria-label={placeholder} placeholder={placeholder} value={value} onChange={(event) => onChange(event.target.value)} /><kbd>⌘ K</kbd></div>;
}

export function FilterPills({ options, value, onChange }: { options: string[]; value: string; onChange: (value: string) => void }) {
  return <div className="filter-pills" role="tablist">{options.map((option) => <button key={option} role="tab" aria-selected={value === option} className={value === option ? "filter-active" : ""} onClick={() => onChange(option)}>{option}</button>)}</div>;
}

export function Form({ onSubmit, children, className = "" }: { onSubmit: (event: FormEvent<HTMLFormElement>) => void; children: ReactNode; className?: string }) {
  return <form className={className} onSubmit={onSubmit}>{children}</form>;
}
