import { Mail, Lock, Smartphone, X } from "lucide-react";

export function EmailHelpModal({ open, onClose }) {
  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="modal-handle" />
        <div className="modal-header">
          <div>
            <h2 className="modal-title">How to find your email</h2>
            <p className="field-hint">Follow any option below to see your email address.</p>
          </div>
          <button className="modal-close" onClick={onClose} aria-label="Close guide">
            <X size={18} />
          </button>
        </div>

        <div className="guide-section">
          <div className="guide-section-title">
            <Smartphone size={16} /> On Android Phone (Gmail)
          </div>
          <div className="guide-steps">
            <div className="guide-step">
              <span className="step-num">1</span>
              <span>Open the <strong>Gmail</strong> app (white envelope with red/blue M).</span>
            </div>
            <div className="guide-step">
              <span className="step-num">2</span>
              <span>Tap your <strong>profile circle</strong> in the top-right corner.</span>
            </div>
            <div className="guide-step">
              <span className="step-num">3</span>
              <span>Your email (ending in <strong>@gmail.com</strong>) is shown right under your name.</span>
            </div>
          </div>
        </div>

        <div className="guide-section">
          <div className="guide-section-title">
            <Mail size={16} /> On iPhone (iOS)
          </div>
          <div className="guide-steps">
            <div className="guide-step">
              <span className="step-num">1</span>
              <span>Open <strong>Settings</strong> and tap your <strong>Name</strong> at the very top.</span>
            </div>
            <div className="guide-step">
              <span className="step-num">2</span>
              <span>Look right below your name to see your email address.</span>
            </div>
          </div>
        </div>

        <div className="guide-section">
          <div className="guide-section-title">
            <Mail size={16} /> Don&apos;t have an email yet?
          </div>
          <div className="guide-steps">
            <div className="guide-step">
              <span className="step-num">1</span>
              <span>Open <strong>Gmail</strong> or visit <strong>mail.google.com</strong> in your browser.</span>
            </div>
            <div className="guide-step">
              <span className="step-num">2</span>
              <span>Tap <strong>Create account → For my personal use</strong>.</span>
            </div>
            <div className="guide-step">
              <span className="step-num">3</span>
              <span>Enter your name, pick an email address, and come back here to sign up.</span>
            </div>
          </div>
        </div>

        <button className="primary-btn" onClick={onClose}>
          Got it, go back
        </button>
      </div>
    </div>
  );
}

export function ResetHelpModal({ open, onClose }) {
  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="modal-handle" />
        <div className="modal-header">
          <div>
            <h2 className="modal-title">Guide to reset password</h2>
            <p className="field-hint">Even if you forgot your email, these steps will help.</p>
          </div>
          <button className="modal-close" onClick={onClose} aria-label="Close guide">
            <X size={18} />
          </button>
        </div>

        <div className="guide-section">
          <div className="guide-section-title">
            <Mail size={16} /> Step 1: Find the email you used
          </div>
          <div className="guide-steps">
            <div className="guide-step">
              <span className="step-num">1</span>
              <span>Open the <strong>Gmail</strong> app or <strong>Phone Settings → Accounts / Google</strong>.</span>
            </div>
            <div className="guide-step">
              <span className="step-num">2</span>
              <span>Tap your profile icon to see all email accounts saved on this phone.</span>
            </div>
            <div className="guide-step">
              <span className="step-num">3</span>
              <span>Copy or note the email address you used when creating your CropBridge account.</span>
            </div>
          </div>
        </div>

        <div className="guide-section">
          <div className="guide-section-title">
            <Lock size={16} /> Step 2: Verify with 6-digit OTP &amp; reset
          </div>
          <div className="guide-steps">
            <div className="guide-step">
              <span className="step-num">1</span>
              <span>Type the exact email you used at sign up and tap <strong>Send 6-Digit Verification Code</strong>.</span>
            </div>
            <div className="guide-step">
              <span className="step-num">2</span>
              <span>Check your email (Inbox or Spam) and enter the <strong>6-digit OTP code</strong> within 5 minutes.</span>
            </div>
            <div className="guide-step">
              <span className="step-num">3</span>
              <span>Once the code is verified, create a new password (<strong>at least 8 characters</strong>) and confirm it.</span>
            </div>
            <div className="guide-step">
              <span className="step-num">4</span>
              <span>Tap <strong>Save New Password</strong>, then log in using your name or email and new password.</span>
            </div>
          </div>
        </div>

        <div className="guide-section">
          <div className="guide-section-title">
            <Smartphone size={16} /> Still cannot remember your email?
          </div>
          <div className="guide-steps">
            <div className="guide-step">
              <span className="step-num">1</span>
              <span>Check with a family member who may have helped set up your phone.</span>
            </div>
            <div className="guide-step">
              <span className="step-num">2</span>
              <span>Or go back to the login page and tap <strong>Create account</strong> to register fresh with a new email.</span>
            </div>
          </div>
        </div>

        <button className="primary-btn" onClick={onClose}>
          Got it, continue
        </button>
      </div>
    </div>
  );
}
