import React, { useState, useRef } from 'react';
import { useAuth } from '../../hooks/useAuth';
import { UserCircleIcon, PaletteIcon, BellIcon, ShieldIcon, LinkIcon, DatabaseIcon } from '../Icons';
import ProfileSection from '../settings/ProfileSection';
import AppearanceSection from '../settings/AppearanceSection';
import NotificationsSection from '../settings/NotificationsSection';
import IntegrationsSection from '../settings/IntegrationsSection';
import AccountSection from '../settings/AccountSection';
import DataManagementSection from '../settings/DataManagementSection';
import { PwaSection } from '../settings/PwaSection';
import { SettingsPageSkeleton } from '../skeletons/PageSkeletons';

import { Search, Sparkles, ArrowRight, Settings, Smartphone, Moon, KeyRound, HardDrive } from 'lucide-react';

interface SearchItem {
    query: string;
    tab: string;
    title: string;
    desc: string;
    scrollToId?: string;
}

const SettingsPage: React.FC = () => {
    const { logout, loading } = useAuth();
    const [activeTab, setActiveTab] = useState('profile');
    const [searchQuery, setSearchQuery] = useState('');
    const mobileTabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
    const desktopTabRefs = useRef<Record<string, HTMLButtonElement | null>>({});

    if (loading) return <SettingsPageSkeleton />;

    const navItems = [
        { id: 'profile', label: 'Profil', icon: UserCircleIcon },
        { id: 'appearance', label: 'Tampilan', icon: PaletteIcon },
        { id: 'pwa', label: 'Aplikasi PWA', icon: Smartphone },
        { id: 'notifications', label: 'Notifikasi', icon: BellIcon },
        { id: 'integrations', label: 'Integrasi', icon: LinkIcon },
        { id: 'database', label: 'Manajemen Data', icon: DatabaseIcon },
        { id: 'account', label: 'Akun & Keamanan', icon: ShieldIcon },
    ];

    const getTabTheme = (tabId: string) => {
        switch (tabId) {
            case 'profile': return {
                gradient: 'from-green-600 to-emerald-600 dark:from-green-500 dark:to-emerald-500',
                hover: 'hover:text-green-600 dark:hover:text-green-400 hover:bg-green-500/5',
                text: 'text-green-600 dark:text-green-400 border-green-500/20'
            };
            case 'appearance': return {
                gradient: 'from-brand-600 to-brand-700 dark:from-brand-500 dark:to-brand-600',
                hover: 'hover:text-brand-600 dark:hover:text-brand-400 hover:bg-brand-500/5',
                text: 'text-brand-600 dark:text-brand-400 border-brand-500/20'
            };
            case 'pwa': return {
                gradient: 'from-emerald-600 to-teal-600 dark:from-emerald-500 dark:to-teal-500',
                hover: 'hover:text-emerald-600 dark:hover:text-emerald-400 hover:bg-emerald-500/5',
                text: 'text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
            };
            case 'notifications': return {
                gradient: 'from-amber-600 to-orange-600 dark:from-amber-500 dark:to-orange-500',
                hover: 'hover:text-amber-600 dark:hover:text-amber-400 hover:bg-amber-500/5',
                text: 'text-amber-600 dark:text-amber-400 border-amber-500/20'
            };
            case 'integrations': return {
                gradient: 'from-brand-600 to-brand-700 dark:from-brand-500 dark:to-brand-600',
                hover: 'hover:text-brand-600 dark:hover:text-brand-400 hover:bg-brand-500/5',
                text: 'text-brand-600 dark:text-brand-400 border-brand-500/20'
            };
            case 'database': return {
                gradient: 'from-slate-700 to-slate-800 dark:from-slate-600 dark:to-slate-700',
                hover: 'hover:text-slate-700 dark:hover:text-slate-300 hover:bg-slate-500/5',
                text: 'text-slate-700 dark:text-slate-300 border-slate-500/20'
            };
            case 'account': return {
                gradient: 'from-rose-600 to-rose-700 dark:from-rose-500 dark:to-rose-600',
                hover: 'hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/5',
                text: 'text-rose-600 dark:text-rose-400 border-rose-500/20'
            };
            default: return {
                gradient: 'from-green-600 to-emerald-600 dark:from-green-500 dark:to-emerald-500',
                hover: 'hover:text-green-600 dark:hover:text-green-400 hover:bg-green-500/5',
                text: 'text-green-600 dark:text-green-400 border-green-500/20'
            };
        }
    };

    const searchItems: SearchItem[] = [
        { query: 'tema', tab: 'appearance', title: 'Tema Aplikasi (Terang/Gelap)', desc: 'Ganti tampilan portal menjadi mode malam atau siang.' },
        { query: 'mode gelap', tab: 'appearance', title: 'Tema Gelap / Dark Mode', desc: 'Aktifkan mode malam untuk kenyamanan mata.' },
        { query: 'mode terang', tab: 'appearance', title: 'Tema Terang / Light Mode', desc: 'Tampilan bersih putih cerah untuk siang hari.' },
        { query: 'kontras', tab: 'appearance', title: 'Kontras Tinggi', desc: 'Tingkatkan keterbacaan warna teks bagi gangguan penglihatan.' },
        { query: 'animasi', tab: 'appearance', title: 'Kurangi Gerakan / Animasi', desc: 'Matikan animasi transisi untuk performa perangkat hemat daya.' },
        { query: 'tutorial', tab: 'appearance', title: 'Mulai Ulang Panduan / Onboarding', desc: 'Reset pemandu interaktif untuk mempelajari kembali fitur-fitur.' },
        { query: 'pwa', tab: 'pwa', title: 'Install Aplikasi PWA', desc: 'Pasang aplikasi di layar utama perangkat untuk akses offline.' },
        { query: 'install', tab: 'pwa', title: 'Install Aplikasi PWA', desc: 'Pasang aplikasi di layar utama perangkat untuk akses offline.' },

        { query: 'profil', tab: 'profile', title: 'Informasi Profil & Avatar', desc: 'Perbarui nama lengkap, foto profil, NIP, atau biodata guru.' },
        { query: 'avatar', tab: 'profile', title: 'Foto Profil / Avatar', desc: 'Unggah foto pribadi atau gunakan avatar kustom.' },
        { query: 'biodata', tab: 'profile', title: 'Biodata & Identitas', desc: 'Kelola informasi instansi dan data mengajar.' },

        { query: 'whatsapp', tab: 'notifications', title: 'Notifikasi & WhatsApp', desc: 'Konfigurasi otomatisasi pesan WhatsApp laporan presensi dan kuis.' },
        { query: 'notifikasi', tab: 'notifications', title: 'Preferensi Notifikasi', desc: 'Kelola push notification, email, dan peringatan presensi.' },

        { query: 'sinkronisasi', tab: 'database', title: 'Sinkronisasi Data Offline', desc: 'Pantau antrean penyimpanan luring dan unggah manual.' },
        { query: 'manajemen data', tab: 'database', title: 'Backup & Manajemen Data', desc: 'Ekspor database siswa, bersihkan sampah, atau backup lokal.' },
        { query: 'backup', tab: 'database', title: 'Backup Data Siswa', desc: 'Cadangkan data presensi dan nilai dalam format JSON/Excel.' },

        { query: 'password', tab: 'account', title: 'Ganti Kata Sandi / Password', desc: 'Perbarui kunci akses akun Anda dengan standar keamanan tinggi.' },
        { query: 'keamanan', tab: 'account', title: 'Keamanan Akun & Sesi', desc: 'Atur batas waktu sesi (session timeout) dan autentikasi ganda.' },
        { query: 'logout', tab: 'account', title: 'Keluar Sesi / Logout', desc: 'Keluar dari akun Portal Guru secara aman.', scrollToId: 'account-logout-section' },
    ];

    const filteredSearch = searchQuery.trim() === ''
        ? []
        : searchItems.filter(item =>
            item.query.toLowerCase().includes(searchQuery.toLowerCase()) ||
            item.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
            item.desc.toLowerCase().includes(searchQuery.toLowerCase())
          );

    const handleSearchSelect = (item: SearchItem) => {
        setActiveTab(item.tab);
        setSearchQuery('');
        if (item.scrollToId) {
            const targetId = item.scrollToId;
            window.setTimeout(() => {
                const el = document.getElementById(targetId);
                if (el) {
                    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    const focusable = el.querySelector<HTMLElement>('button, [href], input, select, textarea');
                    focusable?.focus({ preventScroll: true });
                }
            }, 80);
        }
    };

    const handleTabKeyDown = (
        e: React.KeyboardEvent<HTMLButtonElement>,
        currentIndex: number,
        orientation: 'horizontal' | 'vertical'
    ) => {
        const prevKey = orientation === 'horizontal' ? 'ArrowLeft' : 'ArrowUp';
        const nextKey = orientation === 'horizontal' ? 'ArrowRight' : 'ArrowDown';
        let nextIndex: number | null = null;

        if (e.key === nextKey) {
            nextIndex = (currentIndex + 1) % navItems.length;
        } else if (e.key === prevKey) {
            nextIndex = (currentIndex - 1 + navItems.length) % navItems.length;
        } else if (e.key === 'Home') {
            nextIndex = 0;
        } else if (e.key === 'End') {
            nextIndex = navItems.length - 1;
        }

        if (nextIndex !== null) {
            e.preventDefault();
            const nextId = navItems[nextIndex].id;
            setActiveTab(nextId);
            const refs = orientation === 'horizontal' ? mobileTabRefs.current : desktopTabRefs.current;
            refs[nextId]?.focus();
        }
    };

    const renderContent = () => {
        switch (activeTab) {
            case 'profile': return <ProfileSection />;
            case 'appearance': return <AppearanceSection />;
            case 'pwa': return <PwaSection />;
            case 'notifications': return <NotificationsSection />;
            case 'integrations': return <IntegrationsSection />;
            case 'database': return <DataManagementSection />;
            case 'account': return <AccountSection onLogout={logout} />;
            default: return null;
        }
    };

    return (
        <div className="min-h-screen bg-slate-50 dark:bg-slate-950 p-3 sm:p-4 md:p-8 font-sans pb-24 lg:pb-8 relative overflow-x-clip">
            {/* Background Blob Shines */}
            <div className="absolute top-0 left-1/4 w-96 h-96 bg-emerald-500/5 dark:bg-emerald-400/5 rounded-full blur-3xl -z-10 pointer-events-none"></div>
            <div className="absolute bottom-10 right-1/4 w-96 h-96 bg-green-500/5 dark:bg-green-400/5 rounded-full blur-3xl -z-10 pointer-events-none"></div>

            <div className="max-w-7xl mx-auto space-y-4 sm:space-y-8 relative">
                {/* Premium Header */}
                <header className="relative p-5 sm:p-7 md:p-10 rounded-2xl sm:rounded-3xl bg-[radial-gradient(ellipse_at_top_right,_var(--tw-gradient-stops))] from-green-950 via-emerald-950 to-slate-950 text-white shadow-2xl shadow-emerald-950/30 overflow-hidden isolate border border-emerald-900/30">
                    {/* Decorative Elements */}
                    <div className="absolute -top-24 -right-24 w-64 h-64 bg-emerald-500/20 rounded-full blur-3xl -z-10"></div>
                    <div className="absolute bottom-0 left-0 w-full h-1/2 bg-gradient-to-t from-black/30 to-transparent -z-10"></div>

                    {/* Settings Background Icon */}
                    <div className="absolute top-5 right-5 md:top-8 md:right-8 opacity-20 sm:opacity-30 pointer-events-none">
                        <Settings className="w-14 h-14 sm:w-24 sm:h-24 text-emerald-300" />
                    </div>

                    <div className="relative z-10 animate-fade-in-up space-y-4 sm:space-y-6">
                        <div>
                            <h1 className="text-2xl sm:text-3xl md:text-4xl lg:text-5xl font-bold tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-white via-green-100 to-emerald-200">
                                Pengaturan Portal
                            </h1>
                            <p className="mt-1.5 text-emerald-100/90 text-xs sm:text-sm md:text-base max-w-2xl leading-relaxed">
                                Konfigurasikan profil guru, autentikasi akun, preferensi notifikasi, dan tema tampilan.
                            </p>
                        </div>

                        {/* Integrated Settings Intelligent Search Bar */}
                        <div className="max-w-xl relative">
                            <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                                <Search className="h-4.5 w-4.5 text-emerald-200" />
                            </div>
                            <input
                                type="text"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                placeholder="Cari profil, ganti sandi, mode gelap..."
                                aria-label="Cari opsi pengaturan"
                                className="block w-full pl-10 pr-16 py-2.5 sm:py-3 rounded-xl sm:rounded-2xl border border-white/15 bg-white/10 backdrop-blur-md text-white placeholder-emerald-100/70 focus:outline-none focus:ring-2 focus:ring-emerald-400 focus:border-transparent text-xs sm:text-sm transition-all shadow-inner min-h-[44px]"
                            />
                            {searchQuery && (
                                <button
                                    type="button"
                                    onClick={() => setSearchQuery('')}
                                    aria-label="Hapus kata kunci pencarian"
                                    className="absolute inset-y-0 right-0 min-h-[44px] min-w-[44px] px-3.5 flex items-center justify-center text-xs text-emerald-200 hover:text-white font-semibold transition-transform active:scale-90"
                                >
                                    Batal
                                </button>
                            )}
                        </div>
                    </div>
                </header>

                {/* Intelligent Search Results Board */}
                {filteredSearch.length > 0 && (
                    <div className="bg-white/90 dark:bg-slate-900/80 border border-emerald-500/20 rounded-2xl p-4 sm:p-6 shadow-xl backdrop-blur-xl animate-fade-in space-y-3 relative z-20">
                        <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
                            <Sparkles className="w-5 h-5" />
                            <h3 className="font-bold text-sm sm:text-base">Navigasi Pintar Ditemukan:</h3>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                            {filteredSearch.map((item, index) => {
                                const theme = getTabTheme(item.tab);
                                return (
                                    <button
                                        type="button"
                                        key={index}
                                        onClick={() => handleSearchSelect(item)}
                                        className="flex items-start text-left p-3.5 min-h-[44px] rounded-xl border border-slate-200/70 dark:border-white/10 hover:border-emerald-500 bg-white dark:bg-slate-800/60 hover:bg-emerald-50/50 dark:hover:bg-emerald-950/20 transition-all duration-300 group shadow-sm hover:shadow-md"
                                    >
                                        <div className="min-w-0 flex-1">
                                            <p className="font-bold text-xs sm:text-sm text-slate-800 dark:text-slate-100 group-hover:text-emerald-700 dark:group-hover:text-emerald-400 transition-colors flex items-center justify-between">
                                                {item.title}
                                                <ArrowRight className={`w-3.5 h-3.5 opacity-0 group-hover:opacity-100 group-hover:translate-x-1 transition-all ${theme.text}`} />
                                            </p>
                                            <p className="text-xxs sm:text-xs text-slate-600 dark:text-slate-300 mt-1 line-clamp-2">{item.desc}</p>
                                        </div>
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                )}

                {/* Popular Topics Navigation Helpers (Empty Search State) */}
                {searchQuery === '' && (
                    <div className="flex items-center gap-2 overflow-x-auto pb-1 -mx-3 px-3 scrollbar-hide">
                        <span className="text-xxs font-bold text-slate-600 dark:text-slate-300 uppercase tracking-widest whitespace-nowrap">Pintasan Populer:</span>
                        <button
                            type="button"
                            onClick={() => setActiveTab('appearance')}
                            className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-full border border-slate-200/80 dark:border-white/10 bg-white/90 dark:bg-slate-900/60 hover:border-brand-500/40 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-all duration-300 shadow-sm whitespace-nowrap hover:scale-105 active:scale-95"
                        >
                            <Moon className="w-3.5 h-3.5 text-brand-600 dark:text-brand-400" />
                            <span>Mode Gelap/Terang</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => setActiveTab('account')}
                            className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-full border border-slate-200/80 dark:border-white/10 bg-white/90 dark:bg-slate-900/60 hover:border-red-500/40 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-all duration-300 shadow-sm whitespace-nowrap hover:scale-105 active:scale-95"
                        >
                            <KeyRound className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                            <span>Ganti Sandi Akun</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => setActiveTab('database')}
                            className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-full border border-slate-200/80 dark:border-white/10 bg-white/90 dark:bg-slate-900/60 hover:border-slate-500/40 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-all duration-300 shadow-sm whitespace-nowrap hover:scale-105 active:scale-95"
                        >
                            <HardDrive className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                            <span>Backup Data Siswa</span>
                        </button>
                    </div>
                )}

                {/* Mobile Tab Navigation - Horizontal scroll with visual premium capsules */}
                <div className="lg:hidden overflow-x-auto -mx-3 px-3 scrollbar-hide relative z-10">
                    <div className="pointer-events-none absolute inset-y-0 left-0 w-8 bg-gradient-to-r from-slate-50 to-transparent dark:from-slate-950 z-10"></div>
                    <div className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-slate-50 to-transparent dark:from-slate-950 z-10"></div>
                    <nav
                        role="tablist"
                        aria-label="Menu Pengaturan"
                        aria-orientation="horizontal"
                        className="flex gap-2 p-1.5 sm:p-2 rounded-2xl bg-white/80 dark:bg-slate-900/60 backdrop-blur-xl border border-slate-200/50 dark:border-white/5 shadow-lg min-w-max relative"
                    >
                        {navItems.map((item, idx) => {
                            const theme = getTabTheme(item.id);
                            const isActive = activeTab === item.id;
                            return (
                                <button
                                    type="button"
                                    key={item.id}
                                    ref={(el) => { mobileTabRefs.current[item.id] = el; }}
                                    role="tab"
                                    id={`settings-mobile-tab-${item.id}`}
                                    aria-selected={isActive}
                                    aria-controls={`settings-tabpanel-${item.id}`}
                                    tabIndex={isActive ? 0 : -1}
                                    onClick={() => setActiveTab(item.id)}
                                    onKeyDown={(e) => handleTabKeyDown(e, idx, 'horizontal')}
                                    className={`
                                        flex items-center gap-2 px-3.5 py-2.5 sm:px-4 sm:py-3 min-h-[44px] rounded-xl transition-all duration-150 whitespace-nowrap cursor-pointer active:scale-95
                                        ${isActive
                                            ? `bg-gradient-to-r ${theme.gradient} text-white shadow-md ring-1 ring-white/10`
                                            : `text-slate-700 dark:text-slate-300 hover:bg-slate-100/50 dark:hover:bg-white/5 font-semibold text-xs sm:text-sm`
                                        }
                                        focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60
                                    `}
                                >
                                    <item.icon className={`w-4 h-4 flex-shrink-0 ${isActive ? 'scale-110' : ''}`} />
                                    <span className="font-semibold text-xs sm:text-sm">{item.label}</span>
                                </button>
                            );
                        })}
                    </nav>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-8">
                    {/* Desktop Navigation Sidebar */}
                    <aside className="hidden lg:block lg:col-span-3">
                        <nav
                            role="tablist"
                            aria-label="Menu Pengaturan"
                            aria-orientation="vertical"
                            className="flex flex-col gap-2 p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm sticky top-4"
                        >
                            <div className="px-3 py-2.5 mb-2 border-b border-slate-100 dark:border-white/5">
                                <p className="text-xxs font-bold text-slate-600 dark:text-slate-300 uppercase tracking-widest">Menu Navigasi</p>
                            </div>
                            {navItems.map((item, idx) => {
                                const theme = getTabTheme(item.id);
                                const isActive = activeTab === item.id;
                                return (
                                    <button
                                        type="button"
                                        key={item.id}
                                        ref={(el) => { desktopTabRefs.current[item.id] = el; }}
                                        role="tab"
                                        id={`settings-tab-${item.id}`}
                                        aria-selected={isActive}
                                        aria-controls={`settings-tabpanel-${item.id}`}
                                        tabIndex={isActive ? 0 : -1}
                                        onClick={() => setActiveTab(item.id)}
                                        onKeyDown={(e) => handleTabKeyDown(e, idx, 'vertical')}
                                        className={`
                                            group flex items-center gap-3 w-full text-left px-4 py-3 min-h-[44px] rounded-xl transition-all duration-150 relative overflow-hidden cursor-pointer active:scale-[0.98]
                                            ${isActive
                                                ? `bg-gradient-to-r ${theme.gradient} text-white shadow-md ring-1 ring-white/10`
                                                : `text-slate-700 dark:text-slate-300 ${theme.hover} hover:text-slate-900 dark:hover:text-white`
                                            }
                                            focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60
                                        `}
                                    >
                                        <item.icon className={`w-5 h-5 flex-shrink-0 transition-transform duration-200 ${isActive ? 'scale-110' : 'group-hover:scale-110 group-hover:rotate-6'}`} />
                                        <span className="text-sm font-semibold tracking-wide">{item.label}</span>
                                        {isActive && (
                                            <div className="absolute right-0 top-0 bottom-0 w-1.5 bg-white/30 rounded-l-full"></div>
                                        )}
                                    </button>
                                );
                            })}
                        </nav>
                    </aside>

                    {/* Main Content Area - Render Section with Smooth Fade-in */}
                    <main className="lg:col-span-9">
                        <div
                            key={activeTab}
                            role="tabpanel"
                            id={`settings-tabpanel-${activeTab}`}
                            aria-labelledby={`settings-tab-${activeTab}`}
                            tabIndex={0}
                            className="transition-all duration-500 animate-fade-in focus-visible:outline-none"
                        >
                            {renderContent()}
                        </div>
                    </main>
                </div>
            </div>
        </div>
    );
};

export default SettingsPage;
