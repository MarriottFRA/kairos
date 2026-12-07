import React, { Suspense, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import authService, { brokerErrorCode, describeBrokerError } from '../services/auth';
import { useAuthStatus } from '../hooks/useAuthStatus';
import { ArrowLeft, CircleCheck, Hourglass, Lock, LogIn, Shield, UserPlus } from 'lucide-react';
import {
  Alert,
  Button,
  CardContent,
  CircularProgress,
  Divider,
  IconButton,
  InputAdornment,
  Link,
  TextField,
  cn,
  iconSize,
  type IconButtonProps,
  type TextFieldProps,
} from '@/components/ui';
import KairosMark from '../components/KairosMark';
import AccountPortalActions from '../components/account/AccountPortalActions';
import AccountPortalPanel from '../components/account/AccountPortalPanel';
// [AUTH-DEBUG] temporary sign-in tracing — delete with main/auth/authDebug.ts
import AuthDebugToggle from '../components/AuthDebugToggle';
import './authScene.css';

// Styled Components — Kairos teal aesthetic (lightweight, no WebGL / liquid orbs)
function PageRoot({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[radial-gradient(ellipse_at_top_left,#eef4f3_0%,#f4f6f8_45%,#f4f6f8_100%)] dark:bg-[radial-gradient(ellipse_at_top_left,#10202a_0%,#0a0d13_45%,#0a0d13_100%)]">
      {children}
    </div>
  );
}

function HolographicCard({ children }: { children: React.ReactNode }) {
  return (
    <div className="auth-card auth-card--lift relative box-border w-full max-w-[480px] overflow-visible rounded-[24px] border border-solid border-primary/14 bg-white/90 text-fg backdrop-blur-[20px] backdrop-saturate-[140%] dark:border-primary/18 dark:bg-[#0f141d]/82">
      {children}
    </div>
  );
}

interface SceneButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  startIcon?: React.ReactNode;
}

const SCENE_BUTTON_BASE =
  'relative box-border inline-flex w-full min-w-16 cursor-pointer select-none items-center justify-center font-sans font-semibold leading-[1.75] outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:pointer-events-none disabled:cursor-default';

function SceneButtonContent({ startIcon, children }: Pick<SceneButtonProps, 'startIcon' | 'children'>) {
  return (
    <>
      {startIcon ? (
        <span className="-ml-1 mr-2 inline-flex shrink-0 items-center [&>svg]:size-[22px]">{startIcon}</span>
      ) : null}
      {children}
    </>
  );
}

function PremiumButton({ startIcon, className, children, ...rest }: SceneButtonProps) {
  return (
    <button
      type="button"
      className={cn(
        SCENE_BUTTON_BASE,
        'auth-premium-button overflow-hidden rounded-xl bg-primary px-8 py-[14px] text-[1rem] tracking-[0.2px] text-primary-fg transition-all duration-200 ease-[ease] hover:-translate-y-px hover:brightness-[1.06] active:translate-y-0 disabled:opacity-65',
        className
      )}
      {...rest}
    >
      <SceneButtonContent startIcon={startIcon}>{children}</SceneButtonContent>
    </button>
  );
}

function SecondaryButton({ startIcon, className, children, ...rest }: SceneButtonProps) {
  return (
    <button
      type="button"
      className={cn(
        SCENE_BUTTON_BASE,
        'rounded-[18px] border border-solid border-primary/20 bg-primary/8 px-7 py-[14px] text-[0.95rem] tracking-[0.3px] text-primary backdrop-blur-[10px] transition-all duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] hover:-translate-y-px hover:border-primary/30 hover:bg-primary/12 disabled:text-black/26 dark:disabled:text-white/30',
        className
      )}
      {...rest}
    >
      <SceneButtonContent startIcon={startIcon}>{children}</SceneButtonContent>
    </button>
  );
}

// The field's box is the element marked [data-field-box]; its outline is the
// <fieldset> inside it. Hover and focus borders are left to the field itself.
function StyledTextField({ className, ...props }: TextFieldProps) {
  return (
    <TextField
      className={cn(
        '[&_[data-field-box]]:rounded-2xl [&_[data-field-box]]:bg-black/3 [&_[data-field-box]]:transition-all [&_[data-field-box]]:duration-300 dark:[&_[data-field-box]]:bg-white/5',
        '[&_[data-field-box]:hover]:bg-black/5 dark:[&_[data-field-box]:hover]:bg-white/8',
        '[&_[data-field-box]:focus-within]:bg-white [&_[data-field-box]:focus-within]:ring-3 [&_[data-field-box]:focus-within]:ring-primary/10 dark:[&_[data-field-box]:focus-within]:bg-white/8',
        '[&_fieldset]:border-line [&_label]:font-medium',
        className
      )}
      {...props}
    />
  );
}

function BackButton({ className, ...props }: IconButtonProps) {
  return (
    <IconButton
      className={cn(
        'absolute left-5 top-5 border border-solid border-fg-alpha-20 bg-paper/10 backdrop-blur-[10px] transition-all duration-300 hover:-translate-x-1 hover:bg-paper/20',
        className
      )}
      {...props}
    />
  );
}

const Login: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();

  // The verified company email arrives from the Microsoft entrance on the landing
  // page (router state). If we're here without it (deep link / browser back), we
  // fall back to an in-place "Sign in with Microsoft" button before the password.
  const verifiedEmail = (location.state as { msEmail?: string } | null)?.msEmail;
  const [email, setEmail] = useState(verifiedEmail ?? '');
  const [msVerified, setMsVerified] = useState(!!verifiedEmail);
  const [msVerifying, setMsVerifying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState(''); // non-error notices
  // Terminal "waiting for admin approval" message (account requested / pending).
  const [pendingMsg, setPendingMsg] = useState('');
  // Whether the current error is an account/access problem the portal can fix.
  // Set at the point the error is classified rather than re-sniffed at render,
  // so broker-gate and connectivity failures never offer a pointless link-out.
  const [errorIsAccountRelated, setErrorIsAccountRelated] = useState(false);

  // Background cold-start resume state — drives the "Continue session" button.
  const { status: authStatus, resolving, resumable } = useAuthStatus();

  // In-place Microsoft verification (fallback when landed here without an email).
  const handleMicrosoftVerify = async () => {
    if (!window.authApi) {
      setError('Auth bridge unavailable. Please restart the app.');
      return;
    }
    setError('');
    setInfo('');
    setMsVerifying(true);
    try {
      const result = await window.authApi.beginMicrosoftSignIn();
      setEmail(result.email);
      setMsVerified(true);
    } catch (err) {
      const code = brokerErrorCode(err);
      if (code !== 'cancelled') {
        setError(
          code
            ? describeBrokerError(code)
            : err instanceof Error
            ? err.message
            : 'Marriott SSO sign-in failed.'
        );
      }
    } finally {
      setMsVerifying(false);
    }
  };

  // Switch account: clear the SWA session (cookies) so a different Microsoft
  // account can sign in, then return to the Welcome page to start over.
  const handleUseDifferentAccount = async () => {
    setError('');
    setInfo('');
    setMsVerified(false);
    setEmail('');
    try {
      await authService.microsoftSignOut();
    } catch {
      /* best-effort */
    }
    navigate('/');
  };

  // Only show "Continue session" once a live session is actually confirmed —
  // never a "Checking…" placeholder that could vanish if the resume fails.
  const showContinueSession = resumable && !resolving && authStatus.isActive;

  const handleContinueSession = () => {
    // A restored session grants full access (device already verified) — go in.
    navigate('/signed-in-landing/home', { replace: true });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setErrorIsAccountRelated(false);
    setIsLoading(true);

    try {
      // Passwordless: the broker token (held in main) is the credential.
      await authService.login(email);
      navigate('/auth/device-verify');
    } catch (err: any) {
      console.error('Login error:', err);

      const code = brokerErrorCode(err);
      if (code) {
        // Broker-gate failure — the Microsoft identity step must be redone.
        setError(describeBrokerError(code));
        if (code === 'domain_not_allowed' || code === 'no_principal') {
          setMsVerified(false);
          setEmail('');
        }
        setIsLoading(false);
        return;
      }

      const msg: string = err?.message ?? '';
      if (/not a registered user|not registered/i.test(msg)) {
        // First-time user: request an account with the same broker token, then
        // show the terminal "waiting for approval" screen.
        try {
          await authService.register(email);
          setPendingMsg(
            'Your account has been requested. You can track it, or add the access you need, in the account portal.'
          );
        } catch (regErr: any) {
          const regMsg: string = regErr?.message ?? '';
          if (/pending approval/i.test(regMsg)) {
            setPendingMsg(
              'Your account is still awaiting approval. You can track it in the account portal.'
            );
          } else {
            setError(regMsg || 'Could not request an account. Please try again.');
            setErrorIsAccountRelated(true);
          }
        }
      } else if (/pending approval/i.test(msg)) {
        setPendingMsg(
          'Your account is still awaiting approval. You can track it in the account portal.'
        );
      } else if (msg.includes('Failed to fetch') || msg.includes('NetworkError')) {
        setError('Cannot connect to server. Please check your connection and try again.');
      } else {
        setError(msg || 'Sign-in failed. Please try again.');
        // Anything that reached the server and was refused is, from here, an
        // account or permissions problem — and none of those can be resolved
        // from the desktop app.
        setErrorIsAccountRelated(true);
      }

      setIsLoading(false);
    }
  };

  return (
    <PageRoot>
      {/* Back button */}
      <BackButton onClick={() => navigate('/')} aria-label="Go back">
        <ArrowLeft size={iconSize.medium} />
      </BackButton>
      <div className="relative z-[1] w-full max-w-[480px] px-4">
        <HolographicCard>
          <CardContent className="p-10">
            <div className="mb-8 flex flex-col items-center gap-4">
              <KairosMark
                size={56}
                accent="var(--primary)"
                ring="color-mix(in srgb, var(--fg) 16%, transparent)"
              />
              <h4 className="bg-[linear-gradient(135deg,#0f1620,var(--primary))] bg-clip-text text-[2.2rem] font-extrabold leading-[1.1] tracking-[0.00735em] [-webkit-text-fill-color:transparent] dark:bg-[linear-gradient(135deg,#ffffff,var(--primary))]">
                Welcome Back
              </h4>
            </div>

            <div className="mb-8 text-center">
              <p className="text-[1.05rem] font-medium leading-normal tracking-[0.00938em] text-muted opacity-90">
                Sign in to continue
              </p>
            </div>

            {showContinueSession && (
              <div className="mb-6">
                <PremiumButton
                  onClick={handleContinueSession}
                  startIcon={<Shield />}
                >
                  Continue session
                </PremiumButton>
                {authStatus.lastUserEmail && (
                  <span className="mt-2 block text-center text-caption text-muted">
                    Resume as {authStatus.lastUserEmail}
                  </span>
                )}
                <Divider className="my-4 text-[0.8rem] text-muted">
                  or sign in
                </Divider>
              </div>
            )}

            {error && (
              <Alert
                severity="error"
                className="mb-6 rounded-2xl border border-solid border-[#ef4444]/20 bg-[#ef4444]/8 backdrop-blur-[10px] [&>div:first-child]:text-[#ef4444]"
                onClose={() => {
                  setError('');
                  setErrorIsAccountRelated(false);
                }}
              >
                {error}
                {errorIsAccountRelated && (
                  <div className="mt-3">
                    <AccountPortalActions label="Sort this out in the portal" dense />
                  </div>
                )}
              </Alert>
            )}

            {info && (
              <Alert
                severity="info"
                className="mb-6 rounded-2xl backdrop-blur-[10px]"
                onClose={() => setInfo('')}
              >
                {info}
              </Alert>
            )}

            {pendingMsg ? (
              // Terminal state: account requested / pending approval. Approval and
              // any follow-up access request both happen on Atlas — a desktop
              // session that hasn't verified a device can't reach that API at all —
              // so this is a signpost, not a spinner.
              (<AccountPortalPanel
                title="Finish setting up on Atlas"
                message={pendingMsg}
                actionLabel="Open Atlas portal"
                icon={<Hourglass size={32} color="#ffffff" />}
                accent={['#f59e0b', '#f97316']}
              >
                <div className="w-full text-muted">
                  <Button
                    fullWidth
                    color="inherit"
                    onClick={() => navigate('/')}
                  >
                    Back to Welcome
                  </Button>
                </div>
              </AccountPortalPanel>)
            ) : !msVerified ? (
              // Fallback entrance: reached /login without a verified email (deep
              // link / back). Verify the company Microsoft account in place first.
              (<div className="flex flex-col gap-6">
                <p className="text-center text-body2 text-muted">
                  Verify your company Marriott SSO account to continue.
                </p>
                <PremiumButton
                  onClick={handleMicrosoftVerify}
                  disabled={msVerifying}
                  startIcon={
                    msVerifying ? (
                      <CircularProgress size={20} color="inherit" />
                    ) : (
                      <LogIn />
                    )
                  }
                >
                  {msVerifying ? 'Verifying with Marriott SSO…' : 'Sign in with Marriott SSO'}
                </PremiumButton>
                <SecondaryButton
                  startIcon={<UserPlus />}
                  onClick={() => navigate('/register')}
                  disabled={msVerifying}
                >
                  Request New Account
                </SecondaryButton>
              </div>)
            ) : (
              <form onSubmit={handleSubmit}>
                <div className="flex flex-col gap-6">
                  <StyledTextField
                    fullWidth
                    label="Email"
                    type="email"
                    value={email}
                    readOnly
                    endAdornment={
                      <InputAdornment position="end">
                        <CircleCheck size={iconSize.small} color="#10b981" />
                      </InputAdornment>
                    }
                    helperText="Verified via Marriott SSO"
                    autoComplete="email"
                  />

                  <div className="text-center">
                    <Link
                      component="button"
                      type="button"
                      color="textSecondary"
                      underline="hover"
                      onClick={handleUseDifferentAccount}
                      disabled={isLoading}
                      className={cn('text-caption font-semibold', isLoading && 'opacity-50')}
                    >
                      Not you? Sign in as a different account
                    </Link>
                  </div>

                  <PremiumButton
                    type="submit"
                    startIcon={
                      isLoading ? (
                        <CircularProgress size={20} color="inherit" />
                      ) : (
                        <LogIn />
                      )
                    }
                    disabled={isLoading}
                  >
                    {isLoading ? 'Signing in…' : 'Continue'}
                  </PremiumButton>
                </div>
              </form>
            )}

            <Divider className="my-6 opacity-20" />

            <div className="flex flex-col gap-4">
              <div className="flex items-center justify-center gap-2 opacity-80">
                <Lock size={iconSize.small} className="text-muted" />
                <span className="text-caption font-semibold tracking-[0.3px] text-muted">
                  Marriott SSO • Device-linked authentication
                </span>
              </div>

              <span className="text-center text-caption text-muted opacity-60">
                Made by EMEA FR&A
              </span>
            </div>
          </CardContent>
        </HolographicCard>
      </div>
      {/* [AUTH-DEBUG] temporary sign-in tracing toggle (discreet corner dot) */}
      <AuthDebugToggle />
    </PageRoot>
  );
};

export default Login;
