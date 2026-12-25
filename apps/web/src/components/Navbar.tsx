import React from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { LogOut, Shield, Radio, User, Menu, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function Navbar() {
  const { user, isAdmin, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = React.useState(false);

  const handleLogout = () => {
    logout();
    setMenuOpen(false);
    navigate('/');
  };

  const navLinkClass = (active: boolean) =>
    `inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition ${
      active
        ? 'bg-emerald-500/15 text-emerald-300'
        : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
    }`;

  return (
    <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#070b12]/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Link to="/" className="flex items-center gap-2.5 group">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400 to-teal-600 text-slate-950 shadow-lg shadow-emerald-500/20">
            <Radio className="h-5 w-5" />
          </div>
          <div className="leading-tight">
            <div className="text-base font-extrabold tracking-tight text-white">
              Krikbuzz <span className="text-emerald-400">Live</span>
            </div>
            <div className="hidden text-[10px] font-medium uppercase tracking-widest text-slate-400 sm:block">
              Real-Time Match Centre
            </div>
          </div>
        </Link>

        <nav className="hidden items-center gap-1 md:flex" aria-label="Main navigation">
          <Link to="/" className={navLinkClass(location.pathname === '/')}>
            Matches
          </Link>
          <Link
            to="/match/demo"
            className={navLinkClass(location.pathname.startsWith('/match/'))}
          >
            <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse-dot" />
            Live Centre
          </Link>
          {isAdmin && (
            <Link to="/admin" className={navLinkClass(location.pathname === '/admin')}>
              <Shield className="h-4 w-4 text-amber-400" />
              Admin
            </Link>
          )}
        </nav>

        <div className="hidden items-center gap-2.5 md:flex">
          {user ? (
            <>
              <div className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-1.5 text-sm">
                <User className="h-4 w-4 text-emerald-400" />
                <span className="font-medium text-slate-100">{user.name}</span>
                <span
                  className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                    user.role === 'admin'
                      ? 'bg-amber-500/20 text-amber-300'
                      : 'bg-emerald-500/15 text-emerald-300'
                  }`}
                >
                  {user.role}
                </span>
              </div>
              <button
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700/80 px-3 py-2 text-sm font-medium text-slate-300 transition hover:border-rose-500/50 hover:bg-rose-500/10 hover:text-rose-200"
              >
                <LogOut className="h-4 w-4" />
                Logout
              </button>
            </>
          ) : (
            <>
              <Link to="/login" className="btn-secondary py-2">
                Log in
              </Link>
              <Link to="/signup" className="btn-primary py-2">
                Sign up
              </Link>
            </>
          )}
        </div>

        <button
          className="inline-flex items-center justify-center rounded-lg border border-slate-800 p-2 text-slate-300 hover:bg-slate-800 md:hidden"
          onClick={() => setMenuOpen((o) => !o)}
          aria-label="Toggle navigation menu"
        >
          {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {menuOpen && (
        <div className="border-t border-slate-800 bg-[#0b121e] px-4 py-3 md:hidden">
          <div className="flex flex-col gap-1.5">
            <Link
              to="/"
              onClick={() => setMenuOpen(false)}
              className={navLinkClass(location.pathname === '/')}
            >
              Matches
            </Link>
            <Link
              to="/match/demo"
              onClick={() => setMenuOpen(false)}
              className={navLinkClass(location.pathname.startsWith('/match/'))}
            >
              <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse-dot" />
              Live Centre
            </Link>
            {isAdmin && (
              <Link
                to="/admin"
                onClick={() => setMenuOpen(false)}
                className={navLinkClass(location.pathname === '/admin')}
              >
                <Shield className="h-4 w-4 text-amber-400" />
                Admin Dashboard
              </Link>
            )}
            <div className="mt-2 border-t border-slate-800 pt-2">
              {user ? (
                <div className="flex items-center justify-between">
                  <div className="text-sm text-slate-200">
                    {user.name}{' '}
                    <span className="ml-1 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-emerald-300">
                      {user.role}
                    </span>
                  </div>
                  <button
                    onClick={handleLogout}
                    className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-sm text-rose-300 hover:bg-rose-500/10"
                  >
                    <LogOut className="h-4 w-4" /> Logout
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <Link to="/login" onClick={() => setMenuOpen(false)} className="btn-secondary">
                    Log in
                  </Link>
                  <Link to="/signup" onClick={() => setMenuOpen(false)} className="btn-primary">
                    Sign up
                  </Link>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
