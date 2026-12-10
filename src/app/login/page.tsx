"use client";
import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { motion, useReducedMotion } from "motion/react";
import {
  ArrowRight,
  BellRing,
  Check,
  Eye,
  EyeOff,
  Fingerprint,
  Loader2,
  Lock,
  ScanSearch,
  User,
  Wrench,
} from "lucide-react";
import { biometricsAvailable, markOfferSeen, offerSeen, passkeyErrorMessage, passkeysSupported } from "@/lib/passkeys";
import { supabaseBrowser } from "@/lib/supabase/client";
import { usernameToEmail } from "@/lib/utils";

/**
 * Dutch Lady look: royal blue, milk white and a red accent, with a flowing "milk wave".
 */
const LOGO_SRC = "/dutch-lady-logo-round.png";
const DL = { blue: "#0a4ea3", deep: "#062f6b", sky: "#e8f1fc", red: "#e2231a" };

const FEATURES = [
  { icon: ScanSearch, title: "Find parts fast" },
  { icon: Wrench, title: "Take & return" },
  { icon: BellRing, title: "Low-stock alerts" },
];

export default function LoginPage() {
  const router = useRouter();
  const reduce = useReducedMotion();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [caps, setCaps] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tries, setTries] = useState(0);
  const [busy, setBusy] = useState(false);
  // biometric sign-in (passkeys), decided after mount so the server HTML matches:
  //  "autofill" – the Name field offers the saved passkey in its suggestions; pick it, scan, signed in
  //  "button"   – browsers without passkey autofill get a fingerprint icon inside the Name field instead
  const [bio, setBio] = useState<"none" | "autofill" | "button">("none");
  const [bioBusy, setBioBusy] = useState(false);
  // demo only: the GitHub / Google buttons aren't connected yet, so they just say so
  const [soon, setSoon] = useState<"GitHub" | "Google" | null>(null);
  // after a password sign-in on a device with Face ID / fingerprint, offer once to set it up
  const [offerFor, setOfferFor] = useState<string | null>(null);
  const [enrolled, setEnrolled] = useState(false);

  // the pending autofill request; paused while a password sign-in or passkey setup is running
  const pending = useRef<AbortController | null>(null);
  const paused = useRef(false);
  const listen = useRef<() => void>(() => {});

  const goHome = () => {
    router.replace("/");
    router.refresh();
  };
  const fail = (msg: string) => {
    setTries((t) => t + 1);
    setError(msg);
  };

  useEffect(() => {
    listen.current = async () => {
      if (paused.current) return;
      pending.current?.abort();
      const ac = new AbortController();
      pending.current = ac;
      const { error } = await supabaseBrowser().auth.signInWithPasskey({
        options: { mediation: "conditional", signal: ac.signal },
      });
      if (ac.signal.aborted || paused.current) return;
      if (!error) {
        setBusy(true);
        goHome();
        return;
      }
      const code = (error as { code?: string }).code ?? "";
      // nothing to wait for if the site itself isn't set up for passkeys
      if (["passkey_disabled", "ERROR_INVALID_DOMAIN", "ERROR_INVALID_RP_ID"].includes(code)) return;
      if (code !== "webauthn_challenge_expired") {
        const msg = passkeyErrorMessage(error);
        if (msg) fail(msg);
      }
      setTimeout(() => listen.current(), 800);
    };
  });

  useEffect(() => {
    let alive = true;
    let refresh: ReturnType<typeof setInterval> | undefined;
    (async () => {
      if (!passkeysSupported()) return;
      const autofill = await PublicKeyCredential.isConditionalMediationAvailable?.().catch(() => false);
      if (!alive) return;
      if (!autofill) return setBio("button");
      setBio("autofill");
      listen.current();
      // Supabase's challenge lasts 5 minutes; fetch a fresh one before it runs out
      refresh = setInterval(() => listen.current(), 4 * 60 * 1000);
    })();
    return () => {
      alive = false;
      clearInterval(refresh);
      pending.current?.abort();
    };
  }, []);

  const pause = () => {
    paused.current = true;
    pending.current?.abort();
  };
  const resume = () => {
    paused.current = false;
    if (bio === "autofill") listen.current();
  };

  async function bioSignIn() {
    pause();
    setBioBusy(true);
    setError(null);
    const { error } = await supabaseBrowser().auth.signInWithPasskey();
    if (error) {
      setBioBusy(false);
      const msg = passkeyErrorMessage(error);
      if (msg) fail(msg);
      resume();
      return;
    }
    goHome();
  }

  async function enrol() {
    if (!offerFor) return;
    setBioBusy(true);
    setError(null);
    const { error } = await supabaseBrowser().auth.registerPasskey();
    setBioBusy(false);
    if (error) {
      const msg = passkeyErrorMessage(error);
      if (msg) fail(msg);
      return;
    }
    markOfferSeen(offerFor, "done");
    setEnrolled(true);
    setTimeout(goHome, 900);
  }

  function skipOffer() {
    if (offerFor) markOfferSeen(offerFor, "dismissed");
    goHome();
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    pause();
    setBusy(true);
    setError(null);
    const { data, error } = await supabaseBrowser().auth.signInWithPassword({
      email: usernameToEmail(username),
      password,
    });
    if (error) {
      setBusy(false);
      fail("Wrong name or password.");
      resume();
      return;
    }
    const uid = data.user?.id;
    if (uid && !offerSeen(uid) && (await biometricsAvailable())) {
      setBusy(false);
      setOfferFor(uid);
      return;
    }
    goHome();
  }

  const rise = (i: number) =>
    reduce
      ? {}
      : {
          initial: { opacity: 0, y: 14 },
          animate: { opacity: 1, y: 0 },
          transition: {
            duration: 0.55,
            delay: 0.07 * i,
            ease: [0.22, 1, 0.36, 1] as const,
          },
        };

  return (
    <main
      className="light grid min-h-dvh bg-white lg:grid-cols-[1.1fr_1fr]"
      style={
        {
          "--dl-blue": DL.blue,
          "--dl-deep": DL.deep,
          "--dl-sky": DL.sky,
          "--dl-red": DL.red,
        } as React.CSSProperties
      }
    >
      {/* brand panel */}
      <section className="relative hidden overflow-hidden bg-gradient-to-br from-[var(--dl-blue)] to-[var(--dl-deep)] text-white lg:flex lg:flex-col lg:p-12">
        <div className="pointer-events-none absolute -top-32 -right-24 size-[28rem] rounded-full bg-white/10 blur-3xl" />
        <Dots />

        <motion.div {...rise(0)} className="relative">
          <div className="flex items-center gap-4">
            <Logo size={72} />
            <div className="leading-tight">
              <p className="text-lg font-bold">DLMI Spare Parts</p>
              <p className="text-sm text-white/70">Dutch Lady Milk Industries</p>
            </div>
          </div>
        </motion.div>

        <div className="relative mt-auto mb-auto max-w-md pt-10 pb-40">
          <motion.h2 {...rise(2)} className="text-4xl leading-[1.1] font-bold xl:text-5xl">
            The right spare part,
            <br />
            right when the line stops.
          </motion.h2>

          <ul className="mt-9 space-y-4">
            {FEATURES.map((f, i) => (
              <motion.li key={f.title} {...rise(3 + i)} className="flex items-center gap-4">
                <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-white text-[var(--dl-blue)] shadow-sm">
                  <f.icon className="size-5" />
                </div>
                <p className="font-semibold">{f.title}</p>
              </motion.li>
            ))}
          </ul>
        </div>

        <MilkWave reduce={!!reduce} />
      </section>

      {/* form */}
      <section className="relative flex items-center justify-center overflow-hidden px-5 py-12 sm:px-8">
        {/* small screens: the blue band and wave sit on top instead of beside */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-48 bg-gradient-to-b from-[var(--dl-deep)] to-[var(--dl-blue)] lg:hidden">
          <svg viewBox="0 0 400 40" preserveAspectRatio="none" className="absolute -bottom-px h-10 w-full fill-white">
            <path d="M0 34Q200 -6 400 34V40H0z" />
          </svg>
        </div>

        <div className="relative w-full max-w-sm">
          <motion.div {...rise(0)} className="mb-8 flex flex-col items-center gap-3 lg:hidden">
            <Logo size={88} />
            <p className="text-sm font-semibold text-[var(--dl-deep)]">DLMI Spare Parts</p>
          </motion.div>

          {offerFor ? (
            <BioOffer
              enrolled={enrolled}
              busy={bioBusy}
              error={error}
              tries={tries}
              reduce={!!reduce}
              onEnrol={enrol}
              onSkip={skipOffer}
            />
          ) : (
            <>
              <motion.h1 {...rise(1)} className="text-2xl font-bold text-[var(--dl-deep)] sm:text-3xl">
                Welcome back
              </motion.h1>

              <motion.form {...rise(3)} onSubmit={onSubmit} className="mt-7 space-y-5">
                <Field icon={User}>
                  <input
                    id="u"
                    className={bio === "button" ? "dl-input pr-11" : "dl-input"}
                    placeholder="Name"
                    aria-label="Name"
                    // "webauthn" lets the browser offer saved passkeys in this field's suggestions
                    autoComplete="username webauthn"
                    autoCapitalize="none"
                    autoFocus
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    required
                  />
                  {bio === "button" && (
                    <button
                      type="button"
                      onClick={bioSignIn}
                      disabled={bioBusy || busy}
                      className="absolute top-1/2 right-1.5 grid size-9 -translate-y-1/2 place-items-center rounded-lg text-[var(--dl-blue)] transition-colors hover:bg-[var(--dl-sky)] disabled:opacity-60"
                      aria-label="Sign in with fingerprint or face"
                      title="Fingerprint or face"
                    >
                      {bioBusy ? <Loader2 className="size-4 animate-spin" /> : <Fingerprint className="size-[18px]" />}
                    </button>
                  )}
                </Field>

                <Field icon={Lock}>
                  <input
                    id="p"
                    type={show ? "text" : "password"}
                    className="dl-input pr-11"
                    placeholder="Password"
                    aria-label="Password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    onKeyUp={(e) => setCaps(e.getModifierState("CapsLock"))}
                    onBlur={() => setCaps(false)}
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShow((s) => !s)}
                    className="absolute top-1/2 right-1.5 grid size-9 -translate-y-1/2 place-items-center rounded-lg text-slate-400 transition-colors hover:bg-[var(--dl-sky)] hover:text-[var(--dl-blue)]"
                    aria-label={show ? "Hide password" : "Show password"}
                  >
                    {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </Field>
                {caps && <p className="-mt-3 text-xs text-amber-600">Caps Lock is on</p>}

                {error && (
                  <motion.p
                    key={tries}
                    initial={reduce ? false : { x: 0 }}
                    animate={reduce ? undefined : { x: [0, -6, 6, -3, 0] }}
                    transition={{ duration: 0.35 }}
                    className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-[var(--dl-red)]"
                    role="alert"
                  >
                    {error}
                  </motion.p>
                )}

                <button
                  className="group inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--dl-blue)] text-[15px] font-semibold text-white shadow-lg shadow-[var(--dl-blue)]/30 transition-[background-color,transform] duration-150 hover:bg-[var(--dl-deep)] focus-visible:ring-4 focus-visible:ring-[var(--dl-blue)]/30 focus-visible:outline-none active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
                  disabled={busy}
                >
                  {busy ? (
                    <>
                      <Loader2 className="size-4 animate-spin" /> Signing in…
                    </>
                  ) : (
                    <>
                      Sign in <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
                    </>
                  )}
                </button>
              </motion.form>

              <motion.div {...rise(4)} className="mt-5 space-y-3">
                <div className="flex items-center gap-3 pb-2 text-sm text-slate-500">
                  <span className="h-px flex-1 bg-slate-200" />
                  or
                  <span className="h-px flex-1 bg-slate-200" />
                </div>
                <OAuthButton
                  label="Sign in with GitHub"
                  icon={<GitHubMark />}
                  className="border-[#24292f] bg-[#24292f] text-white hover:bg-[#32383f]"
                  disabled={busy}
                  onClick={() => setSoon("GitHub")}
                />
                <OAuthButton
                  label="Sign in with Google"
                  icon={<GoogleMark />}
                  className="border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                  disabled={busy}
                  onClick={() => setSoon("Google")}
                />
                <p className="min-h-5 text-center text-sm text-slate-500" role="status">
                  {soon && `${soon} sign-in is coming soon.`}
                </p>
              </motion.div>
            </>
          )}
        </div>
      </section>
    </main>
  );
}

/** Shown once after a password sign-in: set up Face ID / fingerprint for next time. */
function BioOffer({
  enrolled,
  busy,
  error,
  tries,
  reduce,
  onEnrol,
  onSkip,
}: {
  enrolled: boolean;
  busy: boolean;
  error: string | null;
  tries: number;
  reduce: boolean;
  onEnrol: () => void;
  onSkip: () => void;
}) {
  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, scale: 0.97 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      className="flex flex-col items-center text-center"
    >
      <div className="relative grid size-24 place-items-center">
        {!reduce && !enrolled && (
          <motion.span
            className="absolute inset-0 rounded-full bg-[var(--dl-blue)]/15"
            animate={{ scale: [1, 1.25, 1], opacity: [0.7, 0, 0.7] }}
            transition={{ duration: 2.2, repeat: Infinity, ease: "easeOut" }}
          />
        )}
        <div
          className={`relative grid size-20 place-items-center rounded-full text-white shadow-lg transition-colors duration-300 ${
            enrolled ? "bg-emerald-500 shadow-emerald-500/30" : "bg-[var(--dl-blue)] shadow-[var(--dl-blue)]/30"
          }`}
        >
          {enrolled ? <Check className="size-10" strokeWidth={2.5} /> : <Fingerprint className="size-10" />}
        </div>
      </div>

      <h1 className="mt-6 text-2xl font-bold text-[var(--dl-deep)]">{enrolled ? "All set" : "Faster sign-in?"}</h1>
      <p className="mt-1.5 text-sm text-slate-500">
        {enrolled ? "Signing you in…" : "Use your fingerprint or face next time."}
      </p>

      {error && (
        <motion.p
          key={tries}
          animate={reduce ? undefined : { x: [0, -6, 6, -3, 0] }}
          transition={{ duration: 0.35 }}
          className="mt-5 w-full rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-[var(--dl-red)]"
          role="alert"
        >
          {error}
        </motion.p>
      )}

      {!enrolled && (
        <div className="mt-7 w-full space-y-2.5">
          <button
            type="button"
            onClick={onEnrol}
            disabled={busy}
            autoFocus
            className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--dl-blue)] text-[15px] font-semibold text-white shadow-lg shadow-[var(--dl-blue)]/30 transition-[background-color,transform] duration-150 hover:bg-[var(--dl-deep)] focus-visible:ring-4 focus-visible:ring-[var(--dl-blue)]/30 focus-visible:outline-none active:scale-[0.98] disabled:opacity-60"
          >
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Fingerprint className="size-4" />} Turn on
          </button>
          <button
            type="button"
            onClick={onSkip}
            disabled={busy}
            className="h-11 w-full rounded-xl text-sm font-medium text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-700"
          >
            Not now
          </button>
        </div>
      )}
    </motion.div>
  );
}

function Field({ icon: Icon, children }: { icon: typeof User; children: React.ReactNode }) {
  return (
    <div className="relative">
      <Icon className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-slate-400" />
      {children}
    </div>
  );
}

/** Logo on the left, text centred across the whole button. */
function OAuthButton({
  label,
  icon,
  className,
  disabled,
  onClick,
}: {
  label: string;
  icon: React.ReactNode;
  className: string;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`relative flex h-12 w-full items-center justify-center rounded-xl border text-[15px] font-semibold transition-[background-color,transform] duration-150 focus-visible:ring-4 focus-visible:ring-[var(--dl-blue)]/30 focus-visible:outline-none active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60 ${className}`}
    >
      <span className="absolute left-5 grid size-6 place-items-center" aria-hidden>
        {icon}
      </span>
      {label}
    </button>
  );
}

function GitHubMark() {
  return (
    <svg viewBox="0 0 16 16" className="size-6 fill-current">
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z" />
    </svg>
  );
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" className="size-6">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

/** The round Dutch Lady logo on a white disc. */
function Logo({ size, className }: { size: number; className?: string }) {
  return (
    <span
      className={`grid shrink-0 place-items-center rounded-full bg-white shadow-lg shadow-black/20 ring-4 ring-white/25 ${className ?? ""}`}
      style={{ width: size, height: size }}
    >
      <Image
        src={LOGO_SRC}
        alt="Dutch Lady"
        width={size}
        height={size}
        priority
        className="size-[84%] object-contain"
      />
    </span>
  );
}

/** Rolling green hills rising to the right, the boy standing on them, and a milk wave along the front. */
function MilkWave({ reduce }: { reduce: boolean }) {
  const drift = reduce
    ? {}
    : {
        animate: { x: [0, -24, 0] },
        transition: {
          duration: 8,
          repeat: Infinity,
          ease: "easeInOut" as const,
        },
      };
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 h-64">
      <svg viewBox="0 0 1440 260" preserveAspectRatio="none" className="absolute inset-0 size-full">
        <defs>
          <linearGradient id="hill-back" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#a6dc78" />
            <stop offset="1" stopColor="#7fc35c" />
          </linearGradient>
          <linearGradient id="hill-front" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#6cc04f" />
            <stop offset="1" stopColor="#3f9a3a" />
          </linearGradient>
        </defs>
        <path d="M0 205C300 180 620 160 900 118c200-30 380-70 540-62v204H0z" fill="url(#hill-back)" />
      </svg>
      {/* the boy stands behind the front hill, which hides the bottom edge of the photo */}
      <motion.div
        initial={reduce ? false : { opacity: 0, y: 40 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.8, delay: 0.3, ease: [0.22, 1, 0.36, 1] }}
        className="absolute right-[5%] bottom-8 h-48 xl:h-64 2xl:h-80"
      >
        <Image
          src="/login-boy-full.png"
          alt=""
          width={362}
          height={570}
          priority
          className="h-full w-auto drop-shadow-xl"
        />
      </motion.div>
      <svg viewBox="0 0 1440 260" preserveAspectRatio="none" className="absolute inset-0 size-full">
        <path d="M0 228c380-24 700-10 1000-30 180-12 320-14 440-6v74H0z" fill="url(#hill-front)" />
      </svg>
      <motion.svg
        {...drift}
        viewBox="0 0 1440 60"
        preserveAspectRatio="none"
        className="absolute -left-10 bottom-0 h-12 w-[calc(100%+80px)] fill-white/50"
      >
        <path d="M0 24C240 4 460 40 740 22s500-20 700 0v38H0z" />
      </motion.svg>
      <svg viewBox="0 0 1440 60" preserveAspectRatio="none" className="absolute bottom-0 h-9 w-full fill-white">
        <path d="M0 30C260 14 520 44 820 30s460-18 620-6v36H0z" />
      </svg>
    </div>
  );
}

/** A soft dotted texture in the top corner. */
function Dots() {
  return (
    <svg className="pointer-events-none absolute top-0 right-0 h-80 w-80 text-white/15" aria-hidden>
      <defs>
        <pattern id="dl-dots" width="18" height="18" patternUnits="userSpaceOnUse">
          <circle cx="2" cy="2" r="1.5" fill="currentColor" />
        </pattern>
        <radialGradient id="dl-dots-fade" cx="100%" cy="0%" r="100%">
          <stop offset="0" stopColor="white" />
          <stop offset="1" stopColor="white" stopOpacity="0" />
        </radialGradient>
        <mask id="dl-dots-mask">
          <rect width="100%" height="100%" fill="url(#dl-dots-fade)" />
        </mask>
      </defs>
      <rect width="100%" height="100%" fill="url(#dl-dots)" mask="url(#dl-dots-mask)" />
    </svg>
  );
}
