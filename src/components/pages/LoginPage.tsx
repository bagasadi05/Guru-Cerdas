import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { MotionDiv } from '../ui/MotionComponents';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useAuth } from '../../hooks/useAuth';
import { supabase } from '../../services/supabase';
import { pushNotificationService } from '../../services/PushNotificationService';
import { useToast } from '../../hooks/useToast';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { MailIcon, LockIcon, UserCircleIcon, EyeIcon, EyeOffIcon, ArrowRightIcon, LightbulbIcon, ShieldIcon } from '../Icons';
import { loginSchema, signupSchema, LoginFormValues, SignupFormValues } from './login/schemas';
import { pageVariants } from '../../utils/animations';
import { authSecurity } from '../../services/AuthSecurityService';
import { rateLimiter } from '../../services/rateLimiter';
import { logger } from '../../services/logger';

const LoginPage: React.FC = () => {
    const navigate = useNavigate();
    const { login, signup, session } = useAuth();
    const toast = useToast();

    const [formMode, setFormMode] = useState<'login' | 'signup'>('login');
    const [loading, setLoading] = useState(false);
    const [showPassword, setShowPassword] = useState(false);

    const [isForgotModalOpen, setIsForgotModalOpen] = useState(false);
    const [forgotEmail, setForgotEmail] = useState('');
    const [forgotLoading, setForgotLoading] = useState(false);

    // Login Form
    const { register: registerLogin, handleSubmit: handleSubmitLogin, formState: { errors: errorsLogin }, reset: resetLogin } = useForm<LoginFormValues>({
        resolver: zodResolver(loginSchema),
    });

    // Signup Form
    const { register: registerSignup, handleSubmit: handleSubmitSignup, formState: { errors: errorsSignup }, reset: resetSignup } = useForm<SignupFormValues>({
        resolver: zodResolver(signupSchema),
    });

    useEffect(() => {
        if (session) {
            navigate('/dashboard', { replace: true });
        }
    }, [session, navigate]);

    const onLoginSubmit = async (data: LoginFormValues) => {
        setLoading(true);
        try {
            let loginEmail = data.email.trim();
            if (!loginEmail.includes('@')) {
                loginEmail = `${loginEmail}@guru.local`;
            }

            if (!rateLimiter.isAllowed('auth')) {
                const cooldown = rateLimiter.getStatus('auth').resetInSeconds || 60;
                toast.error(`Terlalu banyak percobaan masuk. Silakan tunggu ${cooldown} detik sebelum mencoba kembali.`);
                return;
            }

            const lockoutStatus = await authSecurity.isAccountLocked(loginEmail);
            if (lockoutStatus.locked) {
                toast.error(`Akun dikunci sementara karena terlalu banyak percobaan gagal. Coba lagi dalam ${authSecurity.formatLockoutTime(lockoutStatus.remainingTime)}.`);
                return;
            }

            const response = await login(loginEmail, data.password);
            if (response.error) {
                const message = response.error.message.toLowerCase();
                if (message.includes('email not confirmed') || message.includes('email belum dikonfirmasi')) {
                    throw new Error('Email belum diverifikasi. Buka tautan verifikasi di email Anda, lalu coba masuk kembali.');
                }
                if (message.includes('invalid login credentials')) {
                    const attemptResult = await authSecurity.recordFailedAttempt(loginEmail);
                    if (attemptResult.locked) {
                        throw new Error(`Terlalu banyak percobaan masuk yang gagal. Akun dikunci sementara selama ${authSecurity.formatLockoutTime(attemptResult.lockoutDuration)}.`);
                    }
                    throw new Error(`Email atau password tidak sesuai. Sisa percobaan: ${attemptResult.remainingAttempts}.`);
                }
                if (message.includes('database error querying schema') || message.includes('database error')) {
                    logger.error('Login authentication database error', response.error, { email: loginEmail }, 'Auth');
                    throw new Error('Terjadi kendala pada layanan autentikasi. Silakan hubungi administrator.');
                }
                throw response.error;
            }

            await authSecurity.clearLockout(loginEmail);
            rateLimiter.reset('auth');
            
            // Otomatis meminta izin notifikasi setelah login berhasil
            if (response.data?.user) {
                try {
                    await pushNotificationService.enable(response.data.user.id);
                } catch (pushErr) {
                    console.warn("Auto push subscription failed:", pushErr);
                    // Kita tidak melempar error di sini agar login tetap sukses meskipun notif ditolak
                }
            }
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : 'Gagal untuk login.');
        } finally {
            setLoading(false);
        }
    };

    const onSignupSubmit = async (data: SignupFormValues) => {
        setLoading(true);
        try {
            const response = await signup(data.name, data.email, data.password);
            if (response.error) throw response.error;
            if (response.data.user) {
                const needsEmailVerification = !response.data.session;
                toast.success(needsEmailVerification
                    ? 'Pendaftaran berhasil. Verifikasi email terlebih dahulu, lalu tunggu persetujuan Admin sebelum masuk.'
                    : 'Pendaftaran berhasil. Tunggu persetujuan Admin sebelum masuk.');
                setFormMode('login');
                resetSignup();
            }
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : 'Gagal untuk mendaftar.');
        } finally {
            setLoading(false);
        }
    };

    const handleForgotPassword = async (e: React.FormEvent) => {
        e.preventDefault();
        setForgotLoading(true);
        try {
            const { error } = await supabase.auth.resetPasswordForEmail(forgotEmail, {
                redirectTo: window.location.origin + '/',
            });
            if (error) throw error;
            toast.success(`Email pemulihan telah dikirim ke ${forgotEmail}. Silakan periksa kotak masuk Anda.`);
            setIsForgotModalOpen(false);
            setForgotEmail('');
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : 'Gagal mengirim email pemulihan.');
        } finally {
            setForgotLoading(false);
        }
    };

    const isLoginMode = formMode === 'login';

    const toggleMode = () => {
        setFormMode(isLoginMode ? 'signup' : 'login');
        resetLogin();
        resetSignup();
    };

    return (
        <>
            <MotionDiv
                variants={pageVariants}
                initial="initial"
                animate="animate"
                exit="exit"
                className="min-h-[100dvh] w-full bg-gray-950 text-gray-100 flex flex-col justify-center relative overflow-x-hidden py-10 lg:py-0"
            >
                {/* Background effects */}
                <div className="absolute inset-0 bg-gradient-to-br from-brand-900/25 via-gray-950 to-gray-950 z-0"></div>
                <div className="absolute -left-64 top-1/4 w-[800px] h-[800px] bg-brand-500/15 blur-[120px] rounded-full z-0 pointer-events-none"></div>

                <div className="flex flex-col-reverse lg:flex-row items-center lg:items-stretch justify-center w-full max-w-6xl z-10 px-4 sm:px-6 gap-12 lg:gap-20 mx-auto mt-auto mb-auto">
                    
                    {/* Left side text */}
                    <div className="flex-1 flex flex-col justify-center max-w-xl mx-auto lg:mx-0 w-full mt-8 lg:mt-0 text-center lg:text-left">
                        <div className="mb-4 flex flex-col items-center lg:items-start">
                            <span className="hidden lg:block text-6xl font-serif text-brand-400 leading-none mb-2">"</span>
                            <h2 className="text-2xl sm:text-3xl lg:text-5xl font-bold tracking-tight text-white mb-4 lg:mb-6 leading-tight font-display-serif">
                                Mengajar adalah<br/>
                                menyalakan <span className="text-brand-400">obor,</span><br/>
                                bukan <span className="text-brand-400">mengisi bejana.</span>
                            </h2>
                            <p className="text-gray-400 text-sm lg:text-base mb-6 lg:mb-8 max-w-md leading-relaxed mx-auto lg:mx-0">
                                Teruslah belajar, berbagi, dan menginspirasi.<br/>
                                Karena guru hebat, lahir dari semangat<br/>
                                yang tak pernah berhenti.
                            </p>
                            <div className="w-12 h-0.5 bg-brand-500/50 mb-8 lg:mb-10 mx-auto lg:mx-0"></div>
                            
                            <div className="flex items-center gap-3 sm:gap-4 bg-gray-900/60 border border-gray-800 p-3 sm:p-4 rounded-2xl backdrop-blur-sm max-w-md text-left w-full sm:w-auto">
                                <div className="p-2 sm:p-3 bg-brand-950/50 rounded-xl shrink-0">
                                    <LightbulbIcon className="w-4 h-4 sm:w-5 sm:h-5 text-brand-400" />
                                </div>
                                <p className="text-xs text-gray-300 leading-relaxed">
                                    Setiap langkah kecil hari ini,<br className="hidden sm:block"/>
                                    membentuk perubahan besar untuk masa depan.
                                </p>
                            </div>
                        </div>
                    </div>

                    {/* Right side form */}
                    <div className="flex-1 flex items-center justify-center w-full pt-4 lg:pt-0">
                        <div className="login-card !m-0 w-full max-w-md !bg-[#151921] !border-gray-800/60 backdrop-blur-xl shadow-2xl relative p-6 sm:p-8">
                            <img src="/logo_sekolah.png" alt="Logo MI Al Irsyad" className="w-24 h-24 sm:w-28 sm:h-28 mx-auto mb-6 object-contain drop-shadow-md" />
                            <h1 className="text-2xl font-bold text-center text-white mb-2 font-display-serif">
                                <span className="text-brand-400">{isLoginMode ? 'Selamat' : 'Mari'}</span> {isLoginMode ? 'Datang Kembali!' : 'Bergabung!'}
                            </h1>
                            <p className="text-gray-400 text-sm text-center mb-8">
                                {isLoginMode ? 'Masuk untuk melanjutkan ke Portal Guru' : 'Satu langkah lagi menuju kelas digital Anda.'}
                            </p>

                            {isLoginMode ? (
                                <form onSubmit={handleSubmitLogin(onLoginSubmit)} className="space-y-4">
                                    <div className="form-group-icon">
                                        <label htmlFor="login-email" className="sr-only">Email atau Username</label>
                                        <MailIcon className="icon h-5 w-5 text-gray-400" />
                                        <Input
                                            id="login-email"
                                            type="text"
                                            autoCapitalize="none"
                                            autoCorrect="off"
                                            placeholder="Email atau Username (cth: guru1)"
                                            {...registerLogin('email')}
                                            error={errorsLogin.email?.message}
                                            className="pl-10 bg-gray-900/50 border-gray-700/50 focus:border-brand-400/50 text-white placeholder-gray-500"
                                        />
                                    </div>
                                    <div className="form-group-icon relative">
                                        <label htmlFor="login-password" className="sr-only">Password</label>
                                        <LockIcon className="icon h-5 w-5 text-gray-400" />
                                        <Input
                                            id="login-password"
                                            type={showPassword ? 'text' : 'password'}
                                            placeholder="Password"
                                            {...registerLogin('password')}
                                            error={errorsLogin.password?.message}
                                            className="pl-10 pr-10 bg-gray-900/50 border-gray-700/50 focus:border-brand-400/50 text-white placeholder-gray-500"
                                        />
                                        <button
                                            type="button"
                                            onClick={() => setShowPassword(!showPassword)}
                                            className="absolute right-1 top-1/2 -translate-y-1/2 w-11 h-11 flex items-center justify-center text-gray-400 hover:text-gray-300 z-10"
                                            aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                                        >
                                            {showPassword ? <EyeOffIcon className="h-5 w-5" /> : <EyeIcon className="h-5 w-5" />}
                                        </button>
                                    </div>
                                    
                                    <div className="flex items-center justify-end mt-1 mb-2">
                                        <button
                                            type="button"
                                            onClick={() => setIsForgotModalOpen(true)}
                                            className="text-xs text-brand-300 hover:text-brand-200 transition-colors min-h-[44px] inline-flex items-center px-1"
                                        >
                                            Lupa password?
                                        </button>
                                    </div>

                                    <button
                                        type="submit"
                                        aria-busy={loading}
                                        className="w-full bg-brand-600 hover:bg-brand-700 text-white font-semibold py-2.5 px-4 min-h-[44px] rounded-xl transition-all duration-150 flex items-center justify-center gap-2 mt-4 cursor-pointer active:scale-95 shadow-md shadow-brand-600/20"
                                        disabled={loading}
                                    >
                                        {loading ? 'Memproses...' : (
                                            <>
                                                Masuk <ArrowRightIcon className="w-4 h-4" />
                                            </>
                                        )}
                                    </button>
                                </form>
                            ) : (
                                <form onSubmit={handleSubmitSignup(onSignupSubmit)} className="space-y-4">
                                    <div className="form-group-icon">
                                        <label htmlFor="signup-name" className="sr-only">Nama Lengkap</label>
                                        <UserCircleIcon className="icon h-5 w-5 text-gray-400" />
                                        <Input
                                            id="signup-name"
                                            type="text"
                                            placeholder="Nama Lengkap"
                                            {...registerSignup('name')}
                                            error={errorsSignup.name?.message}
                                            className="pl-10 bg-gray-900/50 border-gray-700/50 focus:border-brand-400/50 text-white placeholder-gray-500"
                                        />
                                    </div>
                                    <div className="form-group-icon">
                                        <label htmlFor="signup-email" className="sr-only">Email</label>
                                        <MailIcon className="icon h-5 w-5 text-gray-400" />
                                        <Input
                                            id="signup-email"
                                            type="email"
                                            inputMode="email"
                                            autoCapitalize="none"
                                            autoCorrect="off"
                                            placeholder="Email"
                                            {...registerSignup('email')}
                                            error={errorsSignup.email?.message}
                                            className="pl-10 bg-gray-900/50 border-gray-700/50 focus:border-brand-400/50 text-white placeholder-gray-500"
                                        />
                                    </div>
                                    <div className="form-group-icon relative">
                                        <label htmlFor="signup-password" className="sr-only">Password</label>
                                        <LockIcon className="icon h-5 w-5 text-gray-400" />
                                        <Input
                                            id="signup-password"
                                            type={showPassword ? 'text' : 'password'}
                                            placeholder="Password"
                                            {...registerSignup('password')}
                                            error={errorsSignup.password?.message}
                                            className="pl-10 pr-10 bg-gray-900/50 border-gray-700/50 focus:border-brand-400/50 text-white placeholder-gray-500"
                                        />
                                        <button
                                            type="button"
                                            onClick={() => setShowPassword(!showPassword)}
                                            className="absolute right-1 top-1/2 -translate-y-1/2 w-11 h-11 flex items-center justify-center text-gray-400 hover:text-gray-300 z-10"
                                            aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                                        >
                                            {showPassword ? <EyeOffIcon className="h-5 w-5" /> : <EyeIcon className="h-5 w-5" />}
                                        </button>
                                    </div>
                                    <div className="form-group-icon relative">
                                        <label htmlFor="signup-confirm-password" className="sr-only">Konfirmasi Password</label>
                                        <LockIcon className="icon h-5 w-5 text-gray-400" />
                                        <Input
                                            id="signup-confirm-password"
                                            type={showPassword ? 'text' : 'password'}
                                            placeholder="Konfirmasi Password"
                                            {...registerSignup('confirmPassword')}
                                            error={errorsSignup.confirmPassword?.message}
                                            className="pl-10 pr-10 bg-gray-900/50 border-gray-700/50 focus:border-brand-400/50 text-white placeholder-gray-500"
                                        />
                                    </div>

                                    <button
                                        type="submit"
                                        aria-busy={loading}
                                        className="w-full bg-brand-600 hover:bg-brand-700 text-white font-semibold py-2.5 px-4 min-h-[44px] rounded-xl transition-all duration-150 flex items-center justify-center gap-2 mt-4 cursor-pointer active:scale-95 shadow-md shadow-brand-600/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
                                        disabled={loading}
                                    >
                                        {loading ? 'Memproses...' : (
                                            <>
                                                Daftar <ArrowRightIcon className="w-4 h-4" />
                                            </>
                                        )}
                                    </button>
                                </form>
                            )}
                            
                            <div className="relative flex py-5 sm:py-6 items-center">
                                <div className="flex-grow border-t border-slate-800"></div>
                                <span className="flex-shrink-0 mx-4 text-slate-400 text-xs">atau</span>
                                <div className="flex-grow border-t border-slate-800"></div>
                            </div>
                            
                            <button 
                                type="button" 
                                onClick={toggleMode}
                                className="w-full bg-transparent border border-slate-700 hover:border-slate-500 text-slate-300 hover:text-white font-medium py-2.5 px-4 min-h-[44px] rounded-xl transition-all duration-150 flex items-center justify-center gap-2 mb-4 sm:mb-6 cursor-pointer active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
                            >
                                <UserCircleIcon className="w-4 h-4 text-slate-400" />
                                {isLoginMode ? (
                                    <>Belum punya akun? <span className="text-brand-300 font-semibold">Daftar di sini</span></>
                                ) : (
                                    <>Sudah punya akun? <span className="text-brand-300 font-semibold">Masuk di sini</span></>
                                )}
                            </button>

                            <div className="flex items-center justify-center gap-1.5 text-slate-400 text-xs mt-4 sm:mt-6 mb-3 sm:mb-4">
                                <ShieldIcon className="w-3.5 h-3.5" />
                                <span>Sesi terenkripsi · Gunakan akun guru terdaftar.</span>
                            </div>

                            <div className="text-center border-t border-slate-800/60 pt-4">
                                <Link to="/" className="inline-flex items-center justify-center min-h-[44px] px-3 py-2 text-sm text-slate-400 hover:text-brand-300 transition-colors font-medium">
                                    Kembali ke pemilihan peran
                                </Link>
                            </div>
                        </div>
                    </div>
                </div>
            </MotionDiv>

            <Modal title="Lupa Password" isOpen={isForgotModalOpen} onClose={() => setIsForgotModalOpen(false)}>
                <form onSubmit={handleForgotPassword} className="space-y-4">
                    <p className="text-sm text-gray-600 dark:text-gray-400">Masukkan alamat email Anda. Kami akan mengirimkan tautan untuk mengatur ulang password Anda.</p>
                    <div><label htmlFor="forgot-email" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Email</label><Input type="email" inputMode="email" autoCapitalize="none" autoCorrect="off" id="forgot-email" placeholder="Email terdaftar Anda" required value={forgotEmail} onChange={e => setForgotEmail(e.target.value)} /></div>
                    <div className="flex justify-end gap-2 pt-4">
                        <Button type="button" variant="ghost" onClick={() => setIsForgotModalOpen(false)} disabled={forgotLoading} className="min-h-[44px] px-5 rounded-xl cursor-pointer active:scale-95 transition-all duration-150">Batal</Button>
                        <Button type="submit" aria-busy={forgotLoading} disabled={forgotLoading} className="min-h-[44px] px-6 rounded-xl cursor-pointer active:scale-95 transition-all duration-150">{forgotLoading ? 'Mengirim...' : 'Kirim Tautan'}</Button>
                    </div>
                </form>
            </Modal>
        </>
    );
};

export default LoginPage;