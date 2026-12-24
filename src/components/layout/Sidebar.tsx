import { NavLink, useNavigate } from 'react-router-dom';
import { LogOut, Settings, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { cn, initials } from '../../lib/format';
import { NAV_GROUPS } from '../../lib/navigation';
import { Wordmark } from '../ui/Brand';

interface SidebarProps {
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  if (!user) return null;

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between px-5 pb-5 pt-6">
        <NavLink to="/" onClick={onNavigate} aria-label="LIFELINE dashboard">
          <Wordmark />
        </NavLink>
      </div>

      <nav className="flex-1 overflow-y-auto px-4 pb-4" aria-label="Main navigation">
        {NAV_GROUPS.map((group) => (
          <div key={group.label} className="mb-5">
            <div className="mb-1.5 px-3 text-[10.5px] font-bold uppercase tracking-[0.15em] text-faint">{group.label}</div>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    onClick={onNavigate}
                    className={({ isActive }) => cn('nav-link', isActive && 'active')}
                  >
                    <Icon size={17} strokeWidth={2} />
                    <span>{item.label}</span>
                    {item.to === '/lifeboat' && (
                      <span className="ml-auto rounded-md border border-coral/25 bg-coral-soft px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.08em] text-coral">
                        Rescue
                      </span>
                    )}
                  </NavLink>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="border-t border-line px-4 py-4">
        <NavLink
          to="/settings"
          onClick={onNavigate}
          className={({ isActive }) => cn('nav-link mb-3', isActive && 'active')}
        >
          <Settings size={17} strokeWidth={2} />
          <span>Settings</span>
        </NavLink>
        <div className="flex items-center gap-2.5 rounded-xl border border-line bg-surface px-3 py-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-accent-border bg-accent-soft text-[12px] font-extrabold text-accent">
            {initials(user.name)}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-[12.5px] font-bold text-text">{user.name}</span>
              {user.isDemo && (
                <span className="shrink-0 rounded border border-line bg-surface2 px-1 py-0.5 text-[8.5px] font-bold uppercase tracking-[0.08em] text-muted">
                  Demo
                </span>
              )}
            </div>
            <div className="truncate text-[11px] text-muted">{user.email}</div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted transition hover:bg-surface2 hover:text-text"
            title="Sign out"
            aria-label="Sign out"
          >
            <LogOut size={15} />
          </button>
        </div>
      </div>
    </div>
  );
}

export function Sidebar({ mobileOpen, onCloseMobile }: SidebarProps) {
  return (
    <>
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[252px] border-r border-line bg-sidebar lg:block">
        <SidebarContent />
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-[70] lg:hidden">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onCloseMobile} aria-hidden="true" />
          <aside className="absolute inset-y-0 left-0 flex w-[278px] max-w-[86vw] flex-col border-r border-line bg-sidebar shadow-2xl">
            <button
              type="button"
              onClick={onCloseMobile}
              className="absolute right-3 top-4 z-10 flex h-9 w-9 items-center justify-center rounded-lg text-muted transition hover:bg-surface2 hover:text-text"
              aria-label="Close navigation"
            >
              <X size={18} />
            </button>
            <SidebarContent onNavigate={onCloseMobile} />
          </aside>
        </div>
      )}
    </>
  );
}
