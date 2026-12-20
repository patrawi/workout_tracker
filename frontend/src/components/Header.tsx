import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Home, BarChart3, BookOpen, UtensilsCrossed, User as UserIcon, LogOut, Sparkles, ArrowLeftRight } from "lucide-react";
import { preloadRoute, type PreloadablePath } from "@/lib/route-preload";
import { useMobileKeyboardOpen } from "@/hooks/useMobileKeyboardOpen";
import WeightConverterSheet from "@/components/WeightConverterSheet";

interface HeaderProps {
    onLogout?: () => void;
}

const SHARED_NAV_LINKS: ReadonlyArray<{ name: string; path: PreloadablePath; Icon: typeof BarChart3 }> = [
    { name: "Analytics", path: "/analytics", Icon: BarChart3 },
    { name: "History", path: "/history", Icon: BookOpen },
    { name: "Nutrition", path: "/nutrition", Icon: UtensilsCrossed },
    { name: "Coach", path: "/coach", Icon: Sparkles },
];

const DESKTOP_NAV_LINKS: ReadonlyArray<{ name: string; path: PreloadablePath; Icon: typeof BarChart3 }> = [
    ...SHARED_NAV_LINKS,
    { name: "Profile", path: "/profile", Icon: UserIcon },
];

const MOBILE_TAB_LINKS: ReadonlyArray<{ name: string; path: "/" | PreloadablePath; Icon: typeof BarChart3 }> = [
    { name: "Home", path: "/", Icon: Home },
    ...SHARED_NAV_LINKS,
];

function matchesPath(pathname: string, target: string) {
    if (target === "/") return pathname === "/";
    return pathname === target || pathname.startsWith(`${target}/`);
}

export default function Header({ onLogout }: HeaderProps) {
    const location = useLocation();
    const isProfileActive = matchesPath(location.pathname, "/profile");
    const isMobileKeyboardOpen = useMobileKeyboardOpen(location.pathname);
    const [converterOpen, setConverterOpen] = useState(false);

    return (
        <>
            <header className="sticky top-0 z-50 header-safe mb-5 sm:mb-8 bg-[var(--background)] border-b border-[var(--border)]">
                <div className="max-w-4xl mx-auto flex items-center justify-between gap-3">
                    <Link
                        to="/"
                        className="flex items-center gap-2.5 sm:gap-3 group min-h-11"
                        aria-current={location.pathname === "/" ? "page" : undefined}
                    >
                        <div className="relative flex items-center justify-center w-9 h-9 rounded-xl bg-[var(--card)] border border-[var(--border)] group-hover:border-[var(--color-accent-400)]/40 transition-colors shrink-0">
                            <span className="text-lg sm:text-xl leading-none relative z-10" role="img" aria-label="Dumbbell">
                                🏋️
                            </span>
                            <div
                                className="absolute -inset-1 rounded-full opacity-40 blur-md pointer-events-none group-hover:opacity-70 transition-opacity"
                                style={{
                                    background: "radial-gradient(circle, oklch(0.7 0.2 160), transparent)",
                                }}
                                aria-hidden="true"
                            />
                        </div>
                        <div className="shrink-0">
                            <span className="block whitespace-nowrap text-base sm:text-xl font-bold tracking-tight text-gradient leading-none group-hover:brightness-110 transition-all">
                                Frictionless
                            </span>
                            <span className="block whitespace-nowrap text-[10px] uppercase tracking-wider text-[var(--muted-foreground)] font-medium mt-0.5">
                                AI Tracker
                            </span>
                        </div>
                    </Link>

                    {/* Desktop Navigation (aligned to 896px max-w-4xl track) */}
                    <nav aria-label="Primary" className="hidden sm:flex items-center gap-0.5 md:gap-1 bg-[var(--card)]/70 border border-[var(--border)]/60 rounded-2xl p-1 backdrop-blur-sm">
                        {DESKTOP_NAV_LINKS.map((link) => {
                            const active = matchesPath(location.pathname, link.path);
                            return (
                                <Link
                                    key={link.path}
                                    to={link.path}
                                    aria-current={active ? "page" : undefined}
                                    onMouseEnter={() => preloadRoute(link.path)}
                                    onFocus={() => preloadRoute(link.path)}
                                    className={`inline-flex items-center gap-1.5 whitespace-nowrap px-2.5 md:px-3 py-2 rounded-xl text-sm font-medium transition-colors ${
                                        active
                                            ? "bg-[var(--accent-surface)] text-[var(--color-accent-400)] border border-[var(--accent-border)] font-semibold"
                                            : "text-[var(--muted-foreground)] border border-transparent hover:text-[var(--foreground)] hover:bg-[var(--color-surface-200)]/60"
                                    }`}
                                >
                                    <link.Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                                    {link.name}
                                </Link>
                            );
                        })}

                        <div className="w-px h-5 bg-[var(--border)] mx-0.5 md:mx-1 shrink-0" aria-hidden="true" />
                        <button
                            type="button"
                            onClick={() => setConverterOpen(true)}
                            aria-haspopup="dialog"
                            aria-expanded={converterOpen}
                            className={`inline-flex items-center gap-1 whitespace-nowrap px-2.5 py-2 rounded-xl text-xs font-semibold tabular-nums transition-colors border ${
                                converterOpen
                                    ? "bg-[var(--accent-surface)] text-[var(--color-accent-400)] border-[var(--accent-border)]"
                                    : "border-transparent text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--color-surface-200)]/60"
                            }`}
                            title="Weight converter (lb ↔ kg)"
                        >
                            <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>lb↔kg</span>
                        </button>

                        {onLogout ? (
                            <>
                                <div className="w-px h-5 bg-[var(--border)] mx-0.5 md:mx-1 shrink-0" aria-hidden="true" />
                                <button
                                    type="button"
                                    onClick={onLogout}
                                    className="inline-flex items-center gap-1.5 whitespace-nowrap px-2.5 md:px-3 py-2 rounded-xl text-sm font-medium text-[var(--muted-foreground)] hover:text-red-400 hover:bg-red-500/10 transition-colors group"
                                    title="Log out"
                                >
                                    <LogOut className="w-4 h-4 shrink-0 group-hover:-translate-x-0.5 transition-transform" aria-hidden="true" />
                                    Logout
                                </button>
                            </>
                        ) : null}
                    </nav>

                    {/* Mobile Compact Top Actions (44x44 touch targets) */}
                    <div className="flex sm:hidden items-center gap-1.5">
                        <button
                            type="button"
                            onClick={() => setConverterOpen(true)}
                            aria-label="Open lb to kg converter"
                            aria-haspopup="dialog"
                            aria-expanded={converterOpen}
                            className={`flex flex-col items-center justify-center w-11 h-11 rounded-xl border transition-colors ${
                                converterOpen
                                    ? "bg-[var(--accent-surface)] border-[var(--accent-border)] text-[var(--color-accent-400)]"
                                    : "bg-[var(--card)] border-[var(--border)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                            }`}
                        >
                            <ArrowLeftRight className="w-3.5 h-3.5" aria-hidden="true" />
                            <span className="text-[9px] font-bold leading-none mt-0.5 tracking-tight">lb·kg</span>
                        </button>
                        <Link
                            to="/profile"
                            aria-label="Profile"
                            aria-current={isProfileActive ? "page" : undefined}
                            onTouchStart={() => preloadRoute("/profile")}
                            onFocus={() => preloadRoute("/profile")}
                            className={`grid place-items-center w-11 h-11 rounded-xl border transition-colors ${
                                isProfileActive
                                    ? "bg-[var(--accent-surface)] border-[var(--accent-border)] text-[var(--color-accent-400)]"
                                    : "bg-[var(--card)] border-[var(--border)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                            }`}
                        >
                            <UserIcon className="w-5 h-5" aria-hidden="true" />
                        </Link>
                        {onLogout ? (
                            <button
                                type="button"
                                onClick={onLogout}
                                aria-label="Log out"
                                className="grid place-items-center w-11 h-11 rounded-xl border border-[var(--border)] bg-[var(--card)] text-[var(--muted-foreground)] hover:text-red-400 hover:bg-red-500/10 transition-colors"
                            >
                                <LogOut className="w-5 h-5" aria-hidden="true" />
                            </button>
                        ) : null}
                    </div>
                </div>
            </header>

            {/* Mobile Fixed Bottom Tab Bar — hidden while typing so it never floats above the iOS keyboard */}
            <nav
                aria-label="Primary mobile"
                hidden={isMobileKeyboardOpen}
                className={`${isMobileKeyboardOpen ? "hidden" : "sm:hidden"} fixed bottom-0 left-0 right-0 z-50 mobile-bottom-nav pt-1.5 bg-[var(--card)]/95 backdrop-blur-xl border-t border-[var(--border)]`}
            >
                <div className="grid grid-cols-5 gap-1 max-w-md mx-auto">
                    {MOBILE_TAB_LINKS.map((tab) => {
                        const active = matchesPath(location.pathname, tab.path);
                        const handlePreload = tab.path !== "/" ? () => preloadRoute(tab.path as PreloadablePath) : undefined;
                        return (
                            <Link
                                key={tab.path}
                                to={tab.path}
                                aria-current={active ? "page" : undefined}
                                onTouchStart={handlePreload}
                                onFocus={handlePreload}
                                className={`relative flex flex-col items-center justify-center gap-1 min-h-12 py-1.5 rounded-xl transition-colors ${
                                    active
                                        ? "text-[var(--color-accent-400)] bg-[var(--accent-surface)] font-semibold"
                                        : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                                }`}
                            >
                                {active ? (
                                    <span
                                        aria-hidden="true"
                                        className="absolute top-0.5 w-6 h-0.5 rounded-full bg-[var(--color-accent-400)]"
                                    />
                                ) : null}
                                <tab.Icon className="w-5 h-5 shrink-0" aria-hidden="true" />
                                <span className="text-[11px] leading-none tracking-tight">{tab.name}</span>
                            </Link>
                        );
                    })}
                </div>
            </nav>
            {/* Global quick lb ↔ kg converter sheet */}
            <WeightConverterSheet open={converterOpen} onClose={() => setConverterOpen(false)} />
        </>
    );
}
