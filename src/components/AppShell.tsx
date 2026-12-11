import { AegisLogo } from './AegisLogo';
import { useState, type ReactNode } from 'react';
import {
  Bell,
  LogOut,
  Menu,
  Search,
  ShieldCheck,
  X,
  type LucideIcon,
} from 'lucide-react';
import type { UserAccount } from '../types/eims';

export interface NavItem {
  id: string;
  label: string;
  icon: LucideIcon;
  badgeCount?: number;
}

interface AppShellProps {
  currentUser: UserAccount;
  navItems: NavItem[];
  activeNavId: string;
  onSelectNav: (id: string) => void;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  searchPlaceholder: string;
  activeAlertCount?: number;
  onAlertBellClick?: () => void;
  headerActions?: ReactNode;
  pageTitle: string;
  pageSubtitle: string;
  pageActions?: ReactNode;
  onSignOut: () => void;
  children: ReactNode;
}

export function AppShell({
  currentUser,
  navItems,
  activeNavId,
  onSelectNav,
  searchQuery,
  onSearchChange,
  searchPlaceholder,
  activeAlertCount = 0,
  onAlertBellClick,
  headerActions,
  pageTitle,
  pageSubtitle,
  pageActions,
  onSignOut,
  children,
}: AppShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const initials = currentUser.fullName
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-slate-900 px-4 py-5 text-slate-100">
      <div>
        <div className="flex items-center justify-between px-2 pb-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <span className="block text-base font-bold tracking-tight text-white whitespace-nowrap">
                AegisExam
              </span>
              <span className="block text-[11px] font-medium text-slate-400 whitespace-nowrap">
                {currentUser.role === 'ADMIN' ? 'Administrator Console' : 'Invigilator Operations'}
              </span>
            </div>
          </div>

          <button
            type="button"
            aria-label="Close navigation menu"
            onClick={() => setMobileMenuOpen(false)}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav aria-label="Console navigation" className="space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = item.id === activeNavId;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectNav(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-emerald-600/20 text-emerald-300 border border-emerald-500/30'
                    : 'text-slate-300 hover:bg-slate-800/80 hover:text-white border border-transparent'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {typeof item.badgeCount === 'number' && item.badgeCount > 0 && (
                  <span className="ml-2 font-mono text-xs font-semibold tabular-nums text-amber-300">
                    {item.badgeCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="pt-4">
        <button
          type="button"
          onClick={onSignOut}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2.5 text-xs font-semibold text-slate-300 transition-colors hover:border-slate-700 hover:bg-slate-800 hover:text-white whitespace-nowrap"
        >
          <LogOut className="h-4 w-4 shrink-0" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex">
      {/* Desktop Persistent Sidebar Rail */}
      <aside className="hidden w-64 shrink-0 border-r border-slate-800 bg-slate-900 lg:block">
        <div className="sticky top-0 h-screen overflow-y-auto">{sidebarContent}</div>
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/80 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] border-r border-slate-800 bg-slate-900">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Utility Bar (Template Header) */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-slate-800 bg-slate-900/95 px-4 py-3 backdrop-blur-sm sm:px-6">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-lg border border-slate-800 bg-slate-950 p-2 text-slate-300 hover:text-white lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>

            <div className="relative w-full max-w-md">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                type="search"
                aria-label={searchPlaceholder}
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder={searchPlaceholder}
                className="w-full rounded-xl border border-slate-800 bg-slate-950 py-2 pl-9 pr-3 text-sm text-slate-100 placeholder-slate-500 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
              />
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-3">
            {headerActions}

            {onAlertBellClick && (
              <button
                type="button"
                aria-label={`View active alerts (${activeAlertCount})`}
                onClick={onAlertBellClick}
                className={`relative flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                  activeAlertCount > 0
                    ? 'border-rose-500/40 bg-rose-950/60 text-rose-200 hover:bg-rose-900/60'
                    : 'border-slate-800 bg-slate-950 text-slate-300 hover:text-white'
                }`}
              >
                <Bell className="h-4 w-4 shrink-0" />
                <span className="font-mono tabular-nums">{activeAlertCount}</span>
              </button>
            )}

            <div className="flex items-center gap-2.5 rounded-xl border border-slate-800 bg-slate-950 px-3 py-1.5">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-600/20 text-xs font-bold text-emerald-300">
                {initials || 'US'}
              </div>
              <div className="hidden text-left sm:block">
                <p className="max-w-[210px] truncate text-xs font-semibold text-white">
                  {currentUser.fullName}
                </p>
                <p className="font-mono text-[11px] text-slate-400">{currentUser.role}</p>
              </div>
            </div>
          </div>
        </header>

        {/* Page Title Header */}
        <div className="border-b border-slate-800/80 bg-slate-950 px-4 py-5 sm:px-6">
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4">
            <div className="min-w-0">
              <h1 className="text-xl font-bold tracking-tight text-white sm:text-2xl text-balance">
                {pageTitle}
              </h1>
              <p className="mt-1 text-sm text-slate-400">{pageSubtitle}</p>
            </div>
            {pageActions && <div className="flex flex-wrap items-center gap-2.5">{pageActions}</div>}
          </div>
        </div>

        {/* Main Workspace Body */}
        <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 sm:p-6">{children}</main>
      </div>
    </div>
  );
}
