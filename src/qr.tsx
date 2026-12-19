import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { BrowserMultiFormatReader, type IScannerControls } from "@zxing/browser";
import { QrCode, ScanLine, X } from "lucide-react";
import { Button, Modal } from "./components";

const INVITE_PREFIX = "DORMIES-JOIN:";
const INVITE_PATTERN = /[A-Z0-9]{6}/i;

// The QR contains a short, self-describing payload so a plain QR scanner also
// shows the six-character code a housemate can read out if needed.
export function inviteQrPayload(code: string) {
  return `${INVITE_PREFIX}${code.toUpperCase()}`;
}

// Accepts our QR payload, a plain six-character code, or a Dormies invite link
// (?invite=CODE) so scanning stays forgiving.
export function parseInviteScan(raw: string) {
  const value = raw.trim();
  if (!value) return null;
  const prefixed = value.match(/DORMIES[-_]?JOIN\s*[:=]\s*([A-Z0-9]{6})/i);
  if (prefixed) return prefixed[1].toUpperCase();
  try {
    const fromUrl = new URL(value).searchParams.get("invite");
    if (fromUrl && INVITE_PATTERN.test(fromUrl)) return fromUrl.toUpperCase().replace(/[^A-Z0-9]/gi, "").slice(0, 6);
  } catch {
    // Not a URL — fall through to the plain-code check.
  }
  const plain = value.match(/^([A-Z0-9]{6})$/i);
  return plain ? plain[1].toUpperCase() : null;
}

export function InviteQrCode({ code, size = 208 }: { code: string; size?: number }) {
  const [image, setImage] = useState("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    setImage("");
    setFailed(false);
    if (!code) return;
    void QRCode.toDataURL(inviteQrPayload(code), {
      width: size,
      margin: 1,
      errorCorrectionLevel: "M",
      color: { dark: "#163d29", light: "#ffffff" },
    }).then((url) => { if (active) setImage(url); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [code, size]);

  return <div className="invite-qr" style={{ width: size }}>
    {image ? <img src={image} alt={`QR code for invitation code ${code}`} /> : <div className="invite-qr-placeholder">{failed ? <QrCode size={34} /> : <span className="spinner" />}</div>}
    <small>{failed ? "QR code unavailable" : code}</small>
  </div>;
}

type ScannerStatus = "starting" | "scanning" | "error";

export function InviteQrScanner({ open, onClose, onDetected }: { open: boolean; onClose: () => void; onDetected: (code: string) => void }) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const detectedRef = useRef(false);
  const onDetectedRef = useRef(onDetected);
  const [status, setStatus] = useState<ScannerStatus>("starting");
  const [manualCode, setManualCode] = useState("");

  useEffect(() => { onDetectedRef.current = onDetected; }, [onDetected]);

  const stopScanner = () => {
    controlsRef.current?.stop();
    controlsRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  };

  useEffect(() => {
    if (!open) return;
    let active = true;
    let startTimer = 0;
    detectedRef.current = false;
    setStatus("starting");
    setManualCode("");

    // Let Radix mount the dialog (and the <video>) before attaching the camera.
    startTimer = window.setTimeout(() => {
      if (!active || !videoRef.current) return;
      const reader = new BrowserMultiFormatReader();
      void reader.decodeFromVideoDevice(undefined, videoRef.current, (result) => {
        if (!result || detectedRef.current) return;
        const code = parseInviteScan(result.getText());
        if (!code) return;
        detectedRef.current = true;
        stopScanner();
        onDetectedRef.current(code);
      }).then((controls) => {
        if (!active) { controls.stop(); return; }
        controlsRef.current = controls;
        setStatus("scanning");
      }).catch(() => { if (active) setStatus("error"); });
    }, 60);

    return () => {
      active = false;
      window.clearTimeout(startTimer);
      stopScanner();
    };
  }, [open]);

  const submitManual = () => {
    const code = parseInviteScan(manualCode) || manualCode.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
    if (code.length !== 6 || detectedRef.current) return;
    detectedRef.current = true;
    stopScanner();
    onDetectedRef.current(code);
  };

  return <Modal open={open} onClose={onClose} title="Scan an invite QR code" description="Point your camera at a housemate's invitation QR code, or type the code below.">
    <div className="qr-scanner">
      <div className="qr-scanner-viewport">
        <video ref={videoRef} className="qr-scanner-video" playsInline muted autoPlay />
        <div className="qr-scanner-frame" aria-hidden="true" />
        {status !== "scanning" && <div className="qr-scanner-overlay">
          {status === "starting" ? <><span className="spinner" /><span>Starting camera…</span></> : <><X size={22} /><span>Camera unavailable. Enter the code manually below.</span></>}
        </div>}
      </div>
      <p className="qr-scanner-hint"><ScanLine size={14} /> Keep the QR code inside the frame until it is detected.</p>
      <div className="qr-manual-entry">
        <label className="field-label" htmlFor="manual-invite-code">Or enter the six-character code</label>
        <div className="qr-manual-row">
          <input id="manual-invite-code" className="input invite-input" maxLength={6} value={manualCode} placeholder="ABC123"
            onChange={(event) => setManualCode(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
            onKeyDown={(event) => { if (event.key === "Enter") submitManual(); }} />
          <Button onClick={submitManual} disabled={manualCode.length !== 6}>Use code</Button>
        </div>
      </div>
    </div>
  </Modal>;
}
