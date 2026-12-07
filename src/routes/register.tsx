// Register.tsx — Modern Registration Form
// ---------------------------------------------------------------------------------
// Purpose: User registration with clean, modern design
// ---------------------------------------------------------------------------------

import React, { useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { brokerErrorCode, describeBrokerError } from "../services/auth";
import { ArrowLeft, CircleCheck, Mail, UserPlus } from "lucide-react";
import {
  Alert,
  CardContent,
  CircularProgress,
  IconButton,
  InputAdornment,
  TextField,
  cn,
  iconSize,
  type IconButtonProps,
  type TextFieldProps,
} from "@/components/ui";
import AccountPortalActions from "../components/account/AccountPortalActions";
// ANIMATIONS — the success pulse keyframes live in the stylesheet.
import "./authScene.css";

// ────────────────────────────────────────────────────────────
// STYLED COMPONENTS
// ────────────────────────────────────────────────────────────

function PageRoot({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[radial-gradient(ellipse_at_top_left,#eef4f3_0%,#f4f6f8_45%,#f4f6f8_100%)] dark:bg-[radial-gradient(ellipse_at_top_left,#10202a_0%,#0a0d13_45%,#0a0d13_100%)]">
      {children}
    </div>
  );
}

function StyledCard({ children }: { children: React.ReactNode }) {
  return (
    <div className="auth-card relative box-border w-full max-w-[480px] overflow-visible rounded-[24px] border border-solid border-primary/14 bg-white/90 text-fg backdrop-blur-[20px] backdrop-saturate-[140%] dark:border-primary/18 dark:bg-[#0f141d]/82">
      {children}
    </div>
  );
}

// The field's box is the element marked [data-field-box]; its outline is the
// <fieldset> inside it. The focused outline (2px primary) is the field's own.
function StyledTextField({ className, ...props }: TextFieldProps) {
  return (
    <TextField
      className={cn(
        "[&_[data-field-box]]:rounded-2xl [&_[data-field-box]]:bg-paper/50 [&_[data-field-box]]:backdrop-blur-[10px] [&_[data-field-box]]:transition-all [&_[data-field-box]]:duration-300 [&_[data-field-box]]:ease-[cubic-bezier(0.23,1,0.32,1)] dark:[&_[data-field-box]]:bg-paper/10",
        "[&_[data-field-box]:hover]:bg-paper/60 dark:[&_[data-field-box]:hover]:bg-paper/15",
        "[&_[data-field-box]:focus-within]:bg-paper/70 [&_[data-field-box]:focus-within]:ring-3 [&_[data-field-box]:focus-within]:ring-primary/10 dark:[&_[data-field-box]:focus-within]:bg-paper/20",
        "[&_fieldset]:border-fg-alpha-30 [&_fieldset]:transition-[border-color] [&_fieldset]:duration-300 [&:hover:not(:focus-within)_fieldset]:border-primary/40",
        className
      )}
      {...props}
    />
  );
}

function PremiumButton({
  className,
  children,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      className={cn(
        "auth-premium-button relative box-border inline-flex w-full min-w-16 cursor-pointer select-none items-center justify-center overflow-hidden rounded-xl bg-primary px-8 py-[14px] font-sans text-[1rem] font-semibold leading-[1.75] tracking-[0.2px] text-primary-fg outline-none transition-all duration-200 ease-[ease] hover:-translate-y-px hover:brightness-[1.06] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:translate-y-0 disabled:pointer-events-none disabled:cursor-default disabled:bg-disabled-bg disabled:fg-alpha-26",
        className
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

function BackButton({ className, ...props }: IconButtonProps) {
  return (
    <IconButton
      className={cn(
        "absolute left-5 top-5 border border-solid border-fg-alpha-20 bg-paper/10 backdrop-blur-[10px] transition-all duration-300 hover:-translate-x-1 hover:bg-paper/20",
        className
      )}
      {...props}
    />
  );
}

// ────────────────────────────────────────────────────────────
// MAIN COMPONENT
// ────────────────────────────────────────────────────────────

interface RegisterFormData {
  email: string;
}

export default function Register() {
  const navigate = useNavigate();
  const location = useLocation();

  // Verified company email from the Microsoft entrance (router state); if absent
  // (deep link / back), we verify in place before requesting the account.
  const verifiedEmail = (location.state as { msEmail?: string } | null)?.msEmail;

  const [formData, setFormData] = useState<RegisterFormData>({
    email: verifiedEmail ?? "",
  });

  const [msVerified, setMsVerified] = useState(!!verifiedEmail);
  const [msVerifying, setMsVerifying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Whether the current error is an account/access problem Atlas can fix — set
  // where the error is classified, so broker-gate failures don't offer a
  // pointless link-out.
  const [errorIsAccountRelated, setErrorIsAccountRelated] = useState(false);
  const [success, setSuccess] = useState(false);

  // In-place Microsoft verification (fallback when landed here without an email).
  const handleMicrosoftVerify = async () => {
    if (!window.authApi) {
      setError("Auth bridge unavailable. Please restart the app.");
      return;
    }
    setError(null);
    setMsVerifying(true);
    try {
      const result = await window.authApi.beginMicrosoftSignIn();
      setFormData((f) => ({ ...f, email: result.email }));
      setMsVerified(true);
    } catch (err) {
      const code = brokerErrorCode(err);
      if (code !== "cancelled") {
        setError(
          code
            ? describeBrokerError(code)
            : err instanceof Error
            ? err.message
            : "Marriott SSO sign-in failed."
        );
      }
    } finally {
      setMsVerifying(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    setLoading(true);
    setError(null);
    setErrorIsAccountRelated(false);

    try {
      // Passwordless account request routed through the main process. Main
      // attaches the verified broker token and uses the token's email as
      // identity; the `email` we pass is for display only.
      if (!window.authApi) {
        throw new Error("Auth bridge unavailable");
      }
      await window.authApi.register({ email: formData.email });
      // The account is created UNAPPROVED — do not auto-redirect to a login the
      // user can't use yet; the success state explains the approval step.
      setSuccess(true);
    } catch (err) {
      const code = brokerErrorCode(err);
      if (code) {
        setError(describeBrokerError(code));
        if (code === "domain_not_allowed" || code === "no_principal") {
          setMsVerified(false);
        }
      } else {
        const msg = err instanceof Error ? err.message : "";
        if (/already registered/i.test(msg)) {
          setError(
            `You already have an account for ${formData.email} — please sign in.`
          );
        } else {
          setError(msg || "An unexpected error occurred");
        }
        // The server answered and refused: that is an account/permissions
        // matter, and none of it can be resolved from the desktop app.
        setErrorIsAccountRelated(true);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <PageRoot>
      {/* Back button */}
      <BackButton onClick={() => navigate("/")} aria-label="Go back">
        <ArrowLeft size={iconSize.medium} />
      </BackButton>
      {/* Main content */}
      <div className="relative z-[1] w-full max-w-[480px] px-4">
        <StyledCard>
          <CardContent className="p-10">
            {success ? (
              // Success state
              (<div className="flex flex-col items-center gap-6 py-8">
                <div className="auth-success-pulse flex size-20 items-center justify-center rounded-full bg-[linear-gradient(135deg,#10b981,#059669)] shadow-[0_20px_40px_rgba(16,185,129,0.3)]">
                  <CircleCheck size={48} color="#ffffff" />
                </div>
                <h5 className="bg-[linear-gradient(135deg,#10b981,#059669)] bg-clip-text text-h5 font-bold [-webkit-text-fill-color:transparent]">
                  Account requested
                </h5>
                <p className="text-center text-body1 text-muted">
                  Your account still needs to be approved before you can sign in.
                  Track it — and request the hotels and departments you need — on
                  the Atlas portal.
                </p>
                <AccountPortalActions label="Open Atlas portal" fullWidth />
                <span className="text-center text-caption text-muted opacity-80">
                  This opens in your default web browser. You'll also approve this
                  device on your first sign-in here.
                </span>
                <PremiumButton
                  onClick={() => navigate("/login")}
                  className="text-white"
                >
                  Back to sign in
                </PremiumButton>
              </div>)
            ) : (
              // Registration form
              (<>
                {/* Header */}
                <div className="mb-8 text-center">
                  <div className="auth-icon-tile mx-auto mb-4 flex size-14 items-center justify-center rounded-[20%] bg-primary">
                    <UserPlus size={28} className="text-primary-fg" />
                  </div>
                  <h4 className="mb-2 bg-[linear-gradient(135deg,#0f1620,var(--primary))] bg-clip-text text-[2rem] font-extrabold leading-[1.1] tracking-[0.00735em] [-webkit-text-fill-color:transparent] dark:bg-[linear-gradient(135deg,#ffffff,var(--primary))]">
                    Create Account
                  </h4>
                  <p className="text-body2 text-muted opacity-80">
                    Create your account to get started
                  </p>
                </div>
                {/* Error alert */}
                {error && (
                  <Alert
                    severity="error"
                    className="mb-6 rounded-2xl border border-solid border-[#ef4444]/20 bg-[#ef4444]/8 backdrop-blur-[10px]"
                    onClose={() => {
                      setError(null);
                      setErrorIsAccountRelated(false);
                    }}
                  >
                    {error}
                    {errorIsAccountRelated && (
                      <div className="mt-3">
                        <AccountPortalActions label="Sort this out on Atlas" dense />
                      </div>
                    )}
                  </Alert>
                )}
                {/* Microsoft-gated: verify company identity to request an account */}
                {!msVerified ? (
                  <div className="flex flex-col gap-6">
                    <p className="text-center text-body2 text-muted">
                      Verify your company Marriott SSO account to request an account.
                    </p>
                    <PremiumButton
                      onClick={handleMicrosoftVerify}
                      disabled={msVerifying}
                      className="text-white"
                    >
                      {msVerifying ? (
                        <CircularProgress size={24} color="inherit" className="text-white" />
                      ) : (
                        "Register with Marriott SSO"
                      )}
                    </PremiumButton>
                  </div>
                ) : (
                <form onSubmit={handleSubmit}>
                  <div className="flex flex-col gap-6">
                    {/* Email field (verified via Microsoft — read-only) */}
                    <StyledTextField
                      fullWidth
                      label="Email Address"
                      type="email"
                      value={formData.email}
                      helperText="Verified via Marriott SSO"
                      readOnly
                      startAdornment={
                        <InputAdornment position="start">
                          <Mail size={iconSize.medium} className="text-muted" />
                        </InputAdornment>
                      }
                      endAdornment={
                        <InputAdornment position="end">
                          <CircleCheck size={iconSize.small} color="#10b981" />
                        </InputAdornment>
                      }
                    />

                    <p className="text-center text-body2 text-muted">
                      No password needed — your Marriott SSO identity is your
                      credential. An administrator will approve your account.
                    </p>

                    {/* Submit button */}
                    <PremiumButton
                      type="submit"
                      disabled={loading}
                      className="text-white"
                    >
                      {loading ? (
                        <CircularProgress size={24} color="inherit" className="text-white" />
                      ) : (
                        "Request Account"
                      )}
                    </PremiumButton>
                  </div>
                </form>
                )}
                {/* Sign in link */}
                <div className="mt-6 text-center">
                  <p className="text-body2 text-muted">
                    Already have an account?{" "}
                    <button
                      type="button"
                      onClick={() => navigate("/login")}
                      className="inline-flex cursor-pointer items-center justify-center p-0 align-middle font-sans text-[0.875rem] font-semibold leading-[1.75] tracking-[0.02857em] text-primary outline-none hover:underline focus-visible:underline"
                    >
                      Sign in
                    </button>
                  </p>
                </div>
              </>)
            )}
          </CardContent>
        </StyledCard>
      </div>
    </PageRoot>
  );
}
