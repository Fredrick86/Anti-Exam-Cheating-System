import { AegisLogo } from './AegisLogo';
import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Eye,
  EyeOff,
  Lock,
  Mail,
  ShieldCheck,
  User,
  UserPlus,
  LogIn,
} from 'lucide-react';
import type { UserAccount } from '../types/eims';
import { authenticateUser, registerInvigilatorAccount } from '../utils/eimsEngine';

interface AuthScreenProps {
  users: UserAccount[];
  onAuthSuccess: (user: UserAccount, updatedUsers?: UserAccount[]) => void;
}

type AuthTab = 'signin' | 'signup';

export function AuthScreen({ users, onAuthSuccess }: AuthScreenProps) {
  const [activeTab, setActiveTab] = useState<AuthTab>('signin');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const switchTab = (tab: AuthTab) => {
    setActiveTab(tab);
    setError(null);
    setPassword('');
  };

  const handleSignIn = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const result = authenticateUser(users, email, password);
    if (!result.ok || !result.user) {
      setError(result.error ?? 'Authentication failed.');
      return;
    }
    onAuthSuccess(result.user);
  };

  const handleSignUp = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const result = registerInvigilatorAccount(users, fullName, email, password);
    if (!result.ok || !result.user || !result.users) {
      setError(result.error ?? 'Could not create account.');
      return;
    }
    onAuthSuccess(result.user, result.users);
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col justify-between p-4 sm:p-8">
      <div className="mx-auto flex w-full max-w-5xl flex-1 items-center justify-center py-6">
        <div className="grid w-full overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl lg:grid-cols-12">
          {/* Left Institutional Rail — echoing template sidebar */}
          <div className="flex flex-col justify-between border-b border-slate-800 bg-slate-900/95 p-8 lg:col-span-5 lg:border-b-0 lg:border-r">
            <div>
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400">
                  <ShieldCheck className="h-6 w-6" />
                </div>
                <div>
                  <h1 className="text-lg font-bold tracking-tight text-white">AegisExam EIMS</h1>
                  <p className="text-xs text-slate-400">University Integrity Console</p>
                </div>
              </div>

              <div className="mt-10 space-y-4">
                <h2 className="text-2xl font-bold tracking-tight text-white text-balance">
                  Examination Hall Integrity &amp; QR Desk Verification
                </h2>
                <p className="text-sm leading-relaxed text-slate-300">
                  Role-isolated academic assessment governance. Administrators manage university
                  candidate registries and audit records; Invigilators operate live empty-to-verified
                  desk scanning and explainable AI telemetry triage.
                </p>
              </div>

              <dl className="mt-8 space-y-3 border-t border-slate-800 pt-6 text-xs text-slate-300">
                <div className="flex items-center justify-between">
                  <dt className="text-slate-400">Default Desk Initialization</dt>
                  <dd className="font-mono font-medium text-emerald-400">100% Empty Until Scan</dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-slate-400">New Account Role</dt>
                  <dd className="font-mono font-medium text-slate-200">INVIGILATOR</dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-slate-400">Telemetry Governance</dt>
                  <dd className="font-mono font-medium text-slate-200">Human-in-the-Loop XAI</dd>
                </div>
              </dl>
            </div>
          </div>

          {/* Right Unified Auth Modals / Tabs */}
          <div className="flex flex-col justify-center bg-slate-950/60 p-6 sm:p-10 lg:col-span-7">
            <div className="mx-auto w-full max-w-md">
              {/* Toggleable Tabs */}
              <div
                role="tablist"
                aria-label="Authentication mode"
                className="mb-6 grid grid-cols-2 gap-1 rounded-xl border border-slate-800 bg-slate-900 p-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'signin'}
                  onClick={() => switchTab('signin')}
                  className={`flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors whitespace-nowrap ${
                    activeTab === 'signin'
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <LogIn className="h-4 w-4 shrink-0" />
                  <span>Sign In</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'signup'}
                  onClick={() => switchTab('signup')}
                  className={`flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors whitespace-nowrap ${
                    activeTab === 'signup'
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <UserPlus className="h-4 w-4 shrink-0" />
                  <span>Create Account</span>
                </button>
              </div>

              <div className="mb-6">
                <h3 className="text-xl font-bold text-white">
                  {activeTab === 'signin'
                    ? 'Sign in to your operational console'
                    : 'Create an Invigilator account'}
                </h3>
                <p className="mt-1 text-sm text-slate-400">
                  {activeTab === 'signin'
                    ? 'Administrators route to the Admin Console; Invigilators route to Live Exam Operations.'
                    : 'Newly registered university staff accounts are automatically assigned the Invigilator role.'}
                </p>
              </div>

              {error && (
                <div
                  role="alert"
                  className="mb-5 flex items-start gap-2.5 rounded-xl border border-rose-500/40 bg-rose-950/50 px-4 py-3 text-sm text-rose-200"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                  <span>{error}</span>
                </div>
              )}

              {activeTab === 'signin' ? (
                <form onSubmit={handleSignIn} className="space-y-4" noValidate>
                  <div>
                    <label
                      htmlFor="signin-email"
                      className="mb-1.5 block text-xs font-semibold text-slate-300"
                    >
                      University Email Address
                    </label>
                    <div className="relative">
                      <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                      <input
                        id="signin-email"
                        type="email"
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="name@university.edu"
                        className="w-full rounded-xl border border-slate-800 bg-slate-900 py-2.5 pl-10 pr-4 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                        required
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="signin-password"
                      className="mb-1.5 block text-xs font-semibold text-slate-300"
                    >
                      Password
                    </label>
                    <div className="relative">
                      <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                      <input
                        id="signin-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter your password"
                        className="w-full rounded-xl border border-slate-800 bg-slate-900 py-2.5 pl-10 pr-11 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                        required
                      />
                      <button
                        type="button"
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        onClick={() => setShowPassword((prev) => !prev)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-200"
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500"
                  >
                    <LogIn className="h-4 w-4 shrink-0" />
                    <span>Sign In to EIMS</span>
                  </button>
                </form>
              ) : (
                <form onSubmit={handleSignUp} className="space-y-4" noValidate>
                  <div>
                    <label
                      htmlFor="signup-name"
                      className="mb-1.5 block text-xs font-semibold text-slate-300"
                    >
                      Full Name
                    </label>
                    <div className="relative">
                      <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                      <input
                        id="signup-name"
                        type="text"
                        autoComplete="name"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Dr. Samuel Kamau"
                        className="w-full rounded-xl border border-slate-800 bg-slate-900 py-2.5 pl-10 pr-4 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                        required
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="signup-email"
                      className="mb-1.5 block text-xs font-semibold text-slate-300"
                    >
                      University Email Address
                    </label>
                    <div className="relative">
                      <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                      <input
                        id="signup-email"
                        type="email"
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="invigilator@university.edu"
                        className="w-full rounded-xl border border-slate-800 bg-slate-900 py-2.5 pl-10 pr-4 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                        required
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="signup-password"
                      className="mb-1.5 block text-xs font-semibold text-slate-300"
                    >
                      Password (minimum 6 characters)
                    </label>
                    <div className="relative">
                      <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                      <input
                        id="signup-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Create a secure password"
                        className="w-full rounded-xl border border-slate-800 bg-slate-900 py-2.5 pl-10 pr-11 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                        required
                      />
                      <button
                        type="button"
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        onClick={() => setShowPassword((prev) => !prev)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-200"
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500"
                  >
                    <UserPlus className="h-4 w-4 shrink-0" />
                    <span>Create Invigilator Account</span>
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
