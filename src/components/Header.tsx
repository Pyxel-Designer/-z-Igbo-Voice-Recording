import type { User } from 'firebase/auth';
import { ClipboardCheck, Home, List, Mic, User as UserIcon } from 'lucide-react';
import { AppView } from '../types';

interface HeaderProps {
  activeView: AppView;
  onSelectView: (view: AppView) => void;
  user: User | null;
  username?: string;
  displayName: string;
  isAdmin: boolean;
  authReady: boolean;
  pendingCount: number;
  onSignIn: () => void;
  onSignOut: () => void;
}

export function Header({
  activeView,
  onSelectView,
  user,
  username,
  displayName,
  isAdmin,
  authReady,
  pendingCount,
  onSignIn,
  onSignOut,
}: HeaderProps) {
  const navItems: { id: AppView; label: string; icon: typeof Mic; mobileLabel: string }[] = [
    { id: 'home', label: 'Home', mobileLabel: 'Home', icon: Home },
    { id: 'record', label: 'Record', mobileLabel: 'Record', icon: Mic },
    { id: 'phrases', label: 'Phrases', mobileLabel: 'Phrases', icon: List },
    { id: 'mine', label: 'My Clips', mobileLabel: 'My Clips', icon: UserIcon },
    ...(isAdmin
      ? [
          {
            id: 'review' as AppView,
            label: pendingCount > 0 ? `Review (${pendingCount})` : 'Review',
            mobileLabel: 'Review',
            icon: ClipboardCheck,
          },
        ]
      : []),
  ];

  const shortName = username
    ? `@${username}`
    : (displayName || user?.displayName || 'Account').split(' ')[0];

  return (
    <>
      <header className="sticky top-0 z-30 h-14 bg-white/95 backdrop-blur-md border-b border-[#E7EBE1]">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-8">
          {/* Zone 1: Site icon + wordmark */}
          <button
            type="button"
            onClick={() => onSelectView('home')}
            className="inline-flex items-center gap-2.5 font-display text-lg font-bold tracking-tight text-[#172114] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2A850E] rounded-md"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            <img
              src="/assets/aistudio/logo_bae10ff0.png"
              alt="Olu Igbo logo"
              className="w-8 h-8 rounded-lg object-cover shrink-0 shadow-xs"
            />
            <span>Olu Igbo</span>
          </button>

          {/* Zone 2: Clean single-line text nav links (desktop) */}
          <nav
            aria-label="Primary"
            className="hidden md:flex items-center gap-7 text-sm font-medium"
          >
            {navItems.map((item) => {
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectView(item.id)}
                  className={`relative py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2A850E] rounded-sm ${
                    active ? 'text-[#2A850E] font-semibold' : 'text-[#495446] hover:text-[#172114]'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute left-0 right-0 -bottom-[17px] h-[2px] bg-[#2A850E]"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single primary action */}
          <div className="flex items-center shrink-0">
            {!authReady ? (
              <span className="text-xs text-[#637060] whitespace-nowrap shrink-0">Loading…</span>
            ) : user ? (
              <button
                type="button"
                onClick={onSignOut}
                title={`Signed in as ${username ? `@${username}` : shortName}. Click to sign out.`}
                className="px-4 py-2 text-xs font-semibold text-[#172114] bg-[#EEF1E9] hover:bg-[#E1E6E3] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer max-w-[165px] truncate"
              >
                {shortName} · Sign out
              </button>
            ) : (
              <button
                type="button"
                onClick={onSignIn}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#2A850E] hover:bg-[#216B0A] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Join / Sign in
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Mobile bottom tab navigation (56px height, thumb-zone friendly) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 h-14 bg-white/95 backdrop-blur-md border-t border-[#E7EBE1]"
      >
        <div
          className={`grid h-full items-center ${
            navItems.length >= 5
              ? 'grid-cols-5'
              : navItems.length === 4
              ? 'grid-cols-4'
              : 'grid-cols-3'
          }`}
        >
          {navItems.map((item) => {
            const active = activeView === item.id;
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectView(item.id)}
                className={`flex flex-col items-center justify-center min-h-[44px] gap-0.5 text-[11px] transition-colors cursor-pointer ${
                  active ? 'text-[#2A850E] font-semibold' : 'text-[#637060]'
                }`}
              >
                <Icon className="w-4.5 h-4.5" strokeWidth={active ? 2.25 : 1.75} />
                <span className="whitespace-nowrap truncate max-w-full px-1">
                  {item.mobileLabel}
                  {item.id === 'review' && pendingCount > 0 ? ` (${pendingCount})` : ''}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
}
