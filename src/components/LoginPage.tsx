import React, { useState } from "react";
import { Eye, EyeOff, Loader2, AlertCircle } from "lucide-react";
import { setToken } from "../lib/apiClient";
import { useT } from "../i18n";
import type { SaleUser } from "../types";
import { langHeaders } from "../lib/langHeader";
import { SeasonalDecor } from "./SeasonalDecor";
import { loadSeasonPref, resolveSeason, type Season } from "../lib/season";

/** พื้นหลังหน้าเข้าสู่ระบบตามเทศกาล (ไม่มีเทศกาล = โทนครีมเดิม) */
export const LOGIN_BACKGROUNDS: Record<Season | "none", string> = {
  none: "radial-gradient(120% 90% at 25% 15%, #faf2e8 0%, #efe7da 45%, #ddd1c2 100%)",
  christmas: "radial-gradient(120% 90% at 20% 10%, #fdf6f3 0%, #f3e6e1 42%, #d9e6dc 100%)",
  newyear: "radial-gradient(120% 90% at 50% 0%, #1f2a4a 0%, #101a33 48%, #070b18 100%)",
};

export type LoginResult = { ok: true; user: SaleUser; token: string } | { ok: false; error: string };

/**
 * ส่งชื่อผู้ใช้/รหัสผ่านไปเข้าสู่ระบบ — แยกออกมาเพื่อทดสอบได้โดยไม่ต้องวาดหน้าจอ
 * ชื่อผู้ใช้ไม่สนตัวพิมพ์ใหญ่เล็กและตัดช่องว่างหัวท้าย (บัญชีทั้งหมดเป็นตัวพิมพ์เล็ก)
 */
export async function requestLogin(username: string, password: string): Promise<LoginResult> {
  try {
    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...langHeaders() },
      body: JSON.stringify({ username: username.trim().toLowerCase(), password: password.trim() }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.token && data?.user) return { ok: true, token: data.token, user: data.user };
    return { ok: false, error: String(data?.error || "Invalid username or password") };
  } catch {
    return { ok: false, error: "Network error. Please try again." };
  }
}

/**
 * หน้าเข้าสู่ระบบ (เต็มหน้าจอ) — ต้องล็อกอินก่อนถึงจะเห็นห้อง ราคา หรือข้อมูลลูกค้า
 * พื้นหลังใช้โทนเดียวกับหน้าโหลด (SplashScreen) เพื่อให้สลับหน้าแล้วไม่กระพริบ
 */
export const LoginPage: React.FC<{
  onLogin: (user: SaleUser) => void;
  /** ข้อความแจ้งเหตุที่ต้องล็อกอินใหม่ (เช่น เซสชันหมดอายุ หรือถูกเครื่องอื่นล็อกอินแทน) */
  notice?: string;
}> = ({ onLogin, notice }) => {
  const { t, lang, setLang } = useT();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // ธีมเทศกาล: ใช้ค่าที่ผู้ใช้เลือกไว้ (Auto/Off/…) เหมือนในแอป — เครื่องใหม่ = Auto ตามวันที่
  const [season] = useState<Season | null>(() => resolveSeason(loadSeasonPref(), new Date()));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!username.trim() || !password) { setError(t("Please enter your username and password")); return; }
    setBusy(true);
    setError("");
    const r = await requestLogin(username, password);
    if ("user" in r) {
      setToken(r.token);
      onLogin(r.user);
      return; // หน้านี้ถูกแทนด้วยหน้าหลักแล้ว
    }
    setError(t(r.error));
    setBusy(false);
  };

  const field =
    "w-full h-12 rounded-xl border border-[#e4d9c8] bg-[#fdfbf7] px-4 text-[15px] text-slate-900 outline-none transition-colors placeholder:text-slate-400 focus:border-[#c9a84c] focus:bg-white focus:ring-4 focus:ring-[#c9a84c]/15";

  return (
    <main
      className="relative min-h-dvh overflow-hidden px-4 py-10 flex items-center justify-center"
      style={{ background: LOGIN_BACKGROUNDS[season ?? "none"] }}
      data-season={season ?? undefined}
    >
      {season && <SeasonalDecor season={season} />}
      {/* แสงเฉียงจางๆ เหมือนภาพหน้าโหลด */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-60"
        style={{ background: `repeating-linear-gradient(115deg, rgba(255,255,255,0) 0 140px, rgba(255,255,255,${season === "newyear" ? 0.04 : season === "christmas" ? 0.25 : 0.35}) 140px 230px)` }}
      />

      <div className={`absolute right-4 ${season ? "top-7" : "top-4"} flex overflow-hidden rounded-full border border-[#e4d9c8] bg-white/70 text-[11px] font-bold backdrop-blur`} role="group" aria-label="Language">
        {(["th", "en"] as const).map((l) => (
          <button
            key={l}
            type="button"
            onClick={() => setLang(l)}
            aria-pressed={lang === l}
            className={`px-3 py-1.5 uppercase tracking-wider transition-colors ${lang === l ? "bg-slate-900 text-white" : "text-slate-500 hover:text-slate-900"}`}
          >
            {l}
          </button>
        ))}
      </div>

      <section
        className={`relative w-full max-w-[400px] overflow-hidden rounded-3xl border border-[#e7dccb] bg-white px-7 pb-7 pt-8 sm:px-9 ${season ? `season-card season-card-${season}` : ""}`}
        style={{ boxShadow: "0 24px 60px -24px rgba(90, 70, 45, 0.35), 0 2px 8px rgba(90, 70, 45, 0.08)" }}
        aria-labelledby="login-title"
      >
        <div className="flex flex-col items-center text-center">
          <img src="/logo.jpg" alt="Chaithanin" width={88} height={88} className="h-[88px] w-[88px] object-contain" />
          <p className="mt-2 font-display text-[11px] font-semibold uppercase tracking-[0.28em] text-[#a8872f]">Booking System</p>
          <h1 id="login-title" className="mt-3 text-balance font-display text-[26px] font-semibold leading-tight text-slate-900">
            {t("Sign in to continue")}
          </h1>
          <p className="mt-2 text-balance text-[13px] leading-relaxed text-slate-500">
            {t("Rooms, prices and customer data are available to signed-in staff only.")}
          </p>
        </div>

        <form onSubmit={submit} className="mt-7 space-y-4" noValidate>
          {notice && (
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-center text-[12px] font-semibold text-amber-800" role="status">
              {notice}
            </p>
          )}

          <div>
            <label htmlFor="login-username" className="mb-1.5 block text-[12px] font-semibold text-slate-600">{t("Username")}</label>
            <input
              id="login-username"
              name="username"
              type="text"
              inputMode="email"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              autoFocus
              className={field}
              placeholder="firstname.l"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              aria-invalid={!!error}
            />
          </div>

          <div>
            <label htmlFor="login-password" className="mb-1.5 block text-[12px] font-semibold text-slate-600">{t("Password")}</label>
            <div className="relative">
              <input
                id="login-password"
                name="password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                className={`${field} pr-12`}
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                aria-invalid={!!error}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-1.5 top-1.5 flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                aria-label={showPassword ? t("Hide password") : t("Show password")}
                aria-pressed={showPassword}
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>

          {error && (
            <p className="flex items-start gap-2 rounded-xl bg-rose-50 px-3 py-2.5 text-[12px] font-semibold text-rose-700" role="alert">
              <AlertCircle size={15} className="mt-px shrink-0" />
              <span>{error}</span>
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-slate-900 font-display text-[13px] font-semibold uppercase tracking-[0.18em] text-white shadow-lg transition-all hover:bg-black hover:shadow-xl focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#c9a84c]/40 disabled:cursor-wait disabled:opacity-70"
          >
            {busy ? (<><Loader2 size={16} className="animate-spin" />{t("Signing in…")}</>) : t("Authenticate")}
          </button>
        </form>

        <p className="mt-6 border-t border-[#efe6d8] pt-4 text-center text-[12px] text-slate-400">
          {t("Forgot your password? Contact your administrator.")}
        </p>
      </section>
    </main>
  );
};
