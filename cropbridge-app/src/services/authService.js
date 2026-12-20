const TOKEN_KEY = "cropbridge_jwt_v1";
const USER_KEY = "cropbridge_user_v1";
const OTP_KEY = "cropbridge_reset_otp_v1";
const RESET_TOKEN_KEY = "cropbridge_reset_token_v1";
const API_URL = "http://127.0.0.1:5000";
const OTP_TTL_MS = 5 * 60 * 1000;

function safeRead(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function safeWrite(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

function safeRemove(key) {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // ignore
  }
}

function normalizeText(value) {
  return String(value ?? "").trim().toLowerCase();
}

export function isValidEmail(email) {
  const cleaned = String(email ?? "").trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned);
}

export function getAuthToken() {
  const raw = safeRead(TOKEN_KEY, null);
  return typeof raw === "string" && raw.length > 0 ? raw : null;
}

export function getAuthHeaders(extra = {}) {
  const token = getAuthToken();
  return {
    ...extra,
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

export function getSessionUser() {
  const token = getAuthToken();
  const user = safeRead(USER_KEY, null);
  if (!token || !user || !user.email) return null;
  return user;
}

export function clearSession() {
  const token = getAuthToken();
  if (token) {
    fetch(`${API_URL}/api/auth/logout`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    }).catch(() => {});
  }
  safeRemove(TOKEN_KEY);
  safeRemove(USER_KEY);
}

export async function verifySessionWithServer() {
  const token = getAuthToken();
  if (!token) return null;
  try {
    const res = await fetch(`${API_URL}/api/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.status === 401) {
      safeRemove(TOKEN_KEY);
      safeRemove(USER_KEY);
      return null;
    }
    if (!res.ok) return getSessionUser();
    const data = await res.json().catch(() => ({}));
    if (data.user) {
      safeWrite(USER_KEY, data.user);
      return data.user;
    }
    return getSessionUser();
  } catch {
    // Keep local sanitized session visible if server is briefly restarting
    return getSessionUser();
  }
}

export function formatRoleLabel(role) {
  const r = String(role || "farmer").toLowerCase();
  if (r === "admin") return "Admin";
  if (r === "fpo_officer") return "FPO Officer";
  return "Farmer";
}

export async function registerUser({ fullName, email, password, confirmPassword, role = "farmer", location = "" }) {
  const cleanName = String(fullName ?? "").trim();
  const cleanEmail = String(email ?? "").trim().toLowerCase();
  const cleanPassword = String(password ?? "").trim();
  const cleanConfirm = String(confirmPassword ?? "").trim();
  const cleanRole = String(role ?? "farmer").trim().toLowerCase();
  const cleanLocation = String(location ?? "").trim();

  if (!cleanName || cleanName.length < 2) {
    return { ok: false, error: "Please enter your full name (at least 2 characters)." };
  }
  if (!cleanEmail) {
    return { ok: false, error: "Please enter your email address. Tap 'How do I find my email?' if you need help." };
  }
  if (!isValidEmail(cleanEmail)) {
    return { ok: false, error: "Please enter a valid email address (for example: name@gmail.com)." };
  }
  if (cleanPassword.length < 8) {
    return { ok: false, error: "Password must be at least 8 characters long." };
  }
  if (cleanPassword !== cleanConfirm) {
    return { ok: false, error: "Your passwords do not match. Check both fields carefully." };
  }

  try {
    const res = await fetch(`${API_URL}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        full_name: cleanName,
        email: cleanEmail,
        password: cleanPassword,
        confirm_password: cleanConfirm,
        role: cleanRole,
        location: cleanLocation,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.user) {
      return {
        ok: false,
        error: data.error || "Could not create account. Please try again.",
      };
    }
    return { ok: true, user: data.user };
  } catch {
    return {
      ok: false,
      error: "Cannot reach Flask server at http://127.0.0.1:5000. Make sure python app.py is running.",
    };
  }
}

export async function loginUser({ identifier, password }) {
  const cleanId = String(identifier ?? "").trim();
  const cleanPassword = String(password ?? "").trim();

  if (!cleanId) {
    return { ok: false, error: "Please enter your full name or email address." };
  }
  if (!cleanPassword) {
    return { ok: false, error: "Please enter your password." };
  }

  try {
    const res = await fetch(`${API_URL}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identifier: cleanId, password: cleanPassword }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.token || !data.user) {
      return {
        ok: false,
        status: res.status,
        error: data.error || "Incorrect name/email or password.",
      };
    }
    // Store JWT + sanitized user only (no password ever saved in browser)
    safeWrite(TOKEN_KEY, data.token);
    safeWrite(USER_KEY, data.user);
    return { ok: true, user: data.user, token: data.token };
  } catch {
    return {
      ok: false,
      error: "Cannot reach Flask server at http://127.0.0.1:5000. Make sure python app.py is running.",
    };
  }
}

export async function updateAccountLocation(location) {
  const cleanLoc = String(location ?? "").trim();
  if (cleanLoc.length < 2) {
    return { ok: false, error: "Please enter a valid village, district, or state." };
  }
  try {
    const res = await fetch(`${API_URL}/api/auth/location`, {
      method: "POST",
      headers: getAuthHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ location: cleanLoc }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.user) {
      return { ok: false, error: data.error || "Could not update location." };
    }
    safeWrite(USER_KEY, data.user);
    return { ok: true, user: data.user };
  } catch {
    return { ok: false, error: "Cannot reach Flask server at http://127.0.0.1:5000." };
  }
}

export function clearResetOtp() {
  safeRemove(OTP_KEY);
  safeRemove(RESET_TOKEN_KEY);
}

export async function requestPasswordResetOtp(email) {
  const cleanEmail = normalizeText(email);
  if (!cleanEmail || !isValidEmail(cleanEmail)) {
    return {
      ok: false,
      error: "Please enter a valid email address (for example: name@gmail.com).",
    };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(`${API_URL}/send-otp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({ email: cleanEmail }),
    });
    const data = await res.json().catch(() => ({}));

    if (res.status === 429) {
      return {
        ok: false,
        error: data.error || "Too many OTP requests. Please wait a minute and try again.",
      };
    }
    if (!res.ok || !data.sent) {
      return {
        ok: false,
        error:
          data.error ||
          "Could not send verification email. Check SMTP_EMAIL and SMTP_PASSWORD in .env and restart python app.py.",
      };
    }

    safeWrite(OTP_KEY, {
      email: cleanEmail,
      source: "server",
      delivery: "email",
      expiresAt: Date.now() + (data.expires_in ? data.expires_in * 1000 : OTP_TTL_MS),
    });

    return {
      ok: true,
      user: { email: cleanEmail },
      email: cleanEmail,
      delivery: "email",
      expiresInSeconds: data.expires_in || 300,
      message: data.message || `A 6-digit verification code has been sent to ${cleanEmail}.`,
    };
  } catch {
    return {
      ok: false,
      error: "Cannot reach the Flask email server at http://127.0.0.1:5000. Start it with python app.py and try again.",
    };
  } finally {
    clearTimeout(timeout);
  }
}

export async function verifyPasswordResetOtp({ email, otp }) {
  const cleanEmail = normalizeText(email);
  const cleanOtp = String(otp ?? "").replace(/\D/g, "").trim();

  if (cleanOtp.length !== 6) {
    return { ok: false, error: "Please enter all 6 digits of your verification code." };
  }

  const stored = safeRead(OTP_KEY, null);
  if (!stored || normalizeText(stored.email) !== cleanEmail) {
    return { ok: false, error: "No active verification code for this email. Please tap Resend Code." };
  }
  if (Date.now() > stored.expiresAt) {
    clearResetOtp();
    return { ok: false, error: "Your verification code has expired. Please tap Resend Code." };
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    const res = await fetch(`${API_URL}/verify-otp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({ email: cleanEmail, otp: cleanOtp }),
    });
    clearTimeout(timeout);
    const data = await res.json().catch(() => ({}));

    if (!res.ok || !data.verified) {
      return {
        ok: false,
        error: data.error || "Incorrect verification code. Please try again.",
        remainingAttempts: data.remaining_attempts,
      };
    }

    safeRemove(OTP_KEY);
    if (data.reset_token) {
      safeWrite(RESET_TOKEN_KEY, { email: cleanEmail, token: data.reset_token });
    }
    return { ok: true, verifiedEmail: cleanEmail };
  } catch {
    return {
      ok: false,
      error: "Could not reach the Flask verification server. Make sure python app.py is running.",
    };
  }
}

export async function resetPasswordByEmail({ email, newPassword, confirmPassword }) {
  const cleanEmail = normalizeText(email);
  const cleanNew = String(newPassword ?? "").trim();
  const cleanConfirm = String(confirmPassword ?? "").trim();

  if (!cleanEmail || !isValidEmail(cleanEmail)) {
    return { ok: false, error: "Please enter a valid email address." };
  }
  if (cleanNew.length < 8) {
    return { ok: false, error: "New password must be at least 8 characters long." };
  }
  if (cleanNew !== cleanConfirm) {
    return { ok: false, error: "Passwords do not match. Please type the same password in both boxes." };
  }

  const storedToken = safeRead(RESET_TOKEN_KEY, null);
  const resetToken =
    storedToken && normalizeText(storedToken.email) === cleanEmail ? storedToken.token : "";

  try {
    const res = await fetch(`${API_URL}/api/auth/reset-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: cleanEmail,
        reset_token: resetToken,
        new_password: cleanNew,
        confirm_password: cleanConfirm,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.user) {
      return {
        ok: false,
        error: data.error || "Could not reset password. Please verify your OTP again.",
      };
    }
    safeRemove(RESET_TOKEN_KEY);
    return { ok: true, user: data.user };
  } catch {
    return {
      ok: false,
      error: "Cannot reach Flask server at http://127.0.0.1:5000.",
    };
  }
}
