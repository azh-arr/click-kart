import React, { useEffect, useState } from 'react';
import { KeyRound, ShieldCheck, Store, UserCheck, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch } from '../lib/api';
import type { UserProfile } from '../types';

export function AuthModal() {
  const { authModalOpen, authModalTab, closeAuthModal, loginSuccess, authMeta, showToast } = useApp();

  const [tab, setTab] = useState<'login' | 'register' | 'forgot' | 'admin'>(authModalTab);
  const [accountType, setAccountType] = useState<'customer' | 'seller'>('customer');

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [storeName, setStoreName] = useState('');
  const [gstin, setGstin] = useState('');
  const [storeDesc, setStoreDesc] = useState('');

  // Email verification / password reset
  const [devCodeBanner, setDevCodeBanner] = useState<string | null>(null);
  const [verifyCode, setVerifyCode] = useState('');
  const [pendingVerifyToken, setPendingVerifyToken] = useState<{ token: string; user: UserProfile } | null>(null);

  const [resetEmail, setResetEmail] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [resetStep, setResetStep] = useState<'request' | 'confirm'>('request');

  const [adminPasscode, setAdminPasscode] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setTab(authModalTab);
    setDevCodeBanner(null);
    setPendingVerifyToken(null);
  }, [authModalTab, authModalOpen]);

  if (!authModalOpen) return null;

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await apiFetch<{ token: string; user: UserProfile }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      await loginSuccess(res.token, res.user);
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemoLogin = async (demoType: 'customer' | 'seller') => {
    setSubmitting(true);
    try {
      const res = await apiFetch<{ token: string; user: UserProfile }>('/api/auth/demo-login', {
        method: 'POST',
        body: JSON.stringify({ demoType }),
      });
      await loginSuccess(res.token, res.user);
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await apiFetch<{
        token: string;
        user: UserProfile;
        devVerificationCode?: string;
        verificationNote?: string;
      }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          name,
          email,
          password,
          phone,
          accountType,
          storeName: accountType === 'seller' ? storeName : undefined,
          storeDescription: accountType === 'seller' ? storeDesc : undefined,
          gstin: accountType === 'seller' ? gstin : undefined,
        }),
      });
      setPendingVerifyToken({ token: res.token, user: res.user });
      if (res.devVerificationCode) {
        setDevCodeBanner(`Dev Verification Code: ${res.devVerificationCode} (${res.verificationNote})`);
        setVerifyCode(res.devVerificationCode);
      }
      showToast('Account created! Verify your email code below.', 'success');
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingVerifyToken) return;
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/verify-email', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${pendingVerifyToken.token}`,
        },
        body: JSON.stringify({ code: verifyCode }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Verification failed');
      await loginSuccess(pendingVerifyToken.token, data.user);
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (authMeta?.adminClaimed && !authMeta.hasEnvAdminPasscode) {
        const res = await apiFetch<{ token: string; user: UserProfile }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
        if (res.user.role !== 'admin') throw new Error('Account does not have administrator privileges.');
        await loginSuccess(res.token, res.user);
      } else {
        const res = await apiFetch<{ token: string; user: UserProfile }>('/api/auth/admin-claim', {
          method: 'POST',
          body: JSON.stringify({
            name: name || 'ClickKart Administrator',
            email,
            password,
            passcode: adminPasscode,
          }),
        });
        await loginSuccess(res.token, res.user);
      }
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await apiFetch<{ message: string; devResetCode?: string; note?: string }>(
        '/api/auth/forgot-password',
        { method: 'POST', body: JSON.stringify({ email: resetEmail }) }
      );
      if (res.devResetCode) {
        setDevCodeBanner(`Dev Reset Code: ${res.devResetCode} (${res.note})`);
        setResetCode(res.devResetCode);
      }
      setResetStep('confirm');
      showToast(res.message, 'info');
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ email: resetEmail, code: resetCode, newPassword }),
      });
      showToast(res.message, 'success');
      setTab('login');
      setEmail(resetEmail);
      setResetStep('request');
      setDevCodeBanner(null);
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full max-h-[92vh] overflow-y-auto shadow-2xl">
        <div className="px-6 py-4 bg-teal-700 text-white flex items-center justify-between">
          <div>
            <h2 className="font-display font-bold text-lg">ClickKart Account</h2>
            <p className="text-xs text-teal-100">Shop Smart. Shop Everything.</p>
          </div>
          <button onClick={closeAuthModal} aria-label="Close modal" className="p-1 text-teal-100 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="px-6 pt-4 flex gap-1 border-b border-slate-200 text-xs font-semibold">
          {(
            [
              { id: 'login', label: 'Sign In' },
              { id: 'register', label: 'Register' },
              { id: 'forgot', label: 'Reset Password' },
              { id: 'admin', label: 'Admin' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              onClick={() => {
                setTab(t.id);
                setDevCodeBanner(null);
                setPendingVerifyToken(null);
              }}
              className={`px-3 py-2 border-b-2 transition-colors whitespace-nowrap ${
                tab === t.id
                  ? 'border-teal-700 text-teal-700'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="p-6 space-y-4">
          {devCodeBanner && (
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
              {devCodeBanner}
            </div>
          )}

          {pendingVerifyToken ? (
            <form onSubmit={handleVerifyEmail} className="space-y-4">
              <div className="text-sm font-semibold text-slate-900">Verify your email address</div>
              <p className="text-xs text-slate-600">
                Enter the 6-digit verification code for <strong>{pendingVerifyToken.user.email}</strong>.
              </p>
              <input
                required
                value={verifyCode}
                onChange={(e) => setVerifyCode(e.target.value)}
                placeholder="6-digit verification code"
                className="w-full h-10 px-3 rounded-lg border border-slate-300 font-mono text-sm"
              />
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 py-2.5 rounded-lg bg-teal-700 text-white text-sm font-semibold"
                >
                  Verify & Continue
                </button>
                <button
                  type="button"
                  onClick={() => loginSuccess(pendingVerifyToken.token, pendingVerifyToken.user)}
                  className="px-3 py-2.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-600"
                >
                  Verify Later
                </button>
              </div>
            </form>
          ) : tab === 'login' ? (
            <>
              <form onSubmit={handleLogin} className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Email Address</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Password</label>
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 8 characters"
                    className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-bold"
                >
                  {submitting ? 'Signing In...' : 'Sign In'}
                </button>
              </form>

              <div className="border-t border-slate-100 pt-4 space-y-2.5">
                <div className="text-xs font-semibold text-slate-500">Quick Sample Demo Accounts</div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleDemoLogin('customer')}
                    className="py-2 px-3 rounded-lg border border-slate-200 hover:border-teal-500 text-xs font-semibold text-slate-700 flex items-center justify-center gap-1.5"
                  >
                    <UserCheck className="w-3.5 h-3.5 text-teal-700" /> Demo Customer
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDemoLogin('seller')}
                    className="py-2 px-3 rounded-lg border border-slate-200 hover:border-teal-500 text-xs font-semibold text-slate-700 flex items-center justify-center gap-1.5"
                  >
                    <Store className="w-3.5 h-3.5 text-teal-700" /> Demo Seller
                  </button>
                </div>

                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-600">
                  {authMeta?.googleAuthConfigured
                    ? 'Google Sign-In is configured via GOOGLE_CLIENT_ID.'
                    : 'Google Sign-In structure ready — add GOOGLE_CLIENT_ID in environment secrets to enable live Google OAuth.'}
                </div>
              </div>
            </>
          ) : tab === 'register' ? (
            <form onSubmit={handleRegister} className="space-y-3">
              <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-lg text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setAccountType('customer')}
                  className={`py-1.5 rounded-md ${
                    accountType === 'customer' ? 'bg-white text-teal-700 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  Customer Account
                </button>
                <button
                  type="button"
                  onClick={() => setAccountType('seller')}
                  className={`py-1.5 rounded-md ${
                    accountType === 'seller' ? 'bg-white text-teal-700 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  Seller Registration
                </button>
              </div>

              <input
                required
                placeholder="Full Name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-slate-300 text-sm"
              />
              <input
                type="email"
                required
                placeholder="Email Address"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-slate-300 text-sm"
              />
              <input
                placeholder="Mobile Phone (+91...)"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-slate-300 text-sm"
              />
              <input
                type="password"
                required
                minLength={8}
                placeholder="Password (min 8 characters)"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-slate-300 text-sm"
              />

              {accountType === 'seller' && (
                <div className="space-y-2.5 pt-2 border-t border-slate-100">
                  <div className="text-xs font-semibold text-teal-700">
                    Seller Storefront Details (Admin approval required before listing)
                  </div>
                  <input
                    required
                    placeholder="Store / Business Name"
                    value={storeName}
                    onChange={(e) => setStoreName(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 text-sm"
                  />
                  <input
                    placeholder="GSTIN (Optional)"
                    value={gstin}
                    onChange={(e) => setGstin(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 text-sm font-mono"
                  />
                  <textarea
                    rows={2}
                    placeholder="Short description of products you sell"
                    value={storeDesc}
                    onChange={(e) => setStoreDesc(e.target.value)}
                    className="w-full p-2.5 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-bold"
              >
                {submitting ? 'Creating Account...' : accountType === 'seller' ? 'Apply as Seller' : 'Create Account'}
              </button>
            </form>
          ) : tab === 'forgot' ? (
            resetStep === 'request' ? (
              <form onSubmit={handleForgotRequest} className="space-y-3">
                <p className="text-xs text-slate-600">
                  Enter your registered email address to receive a password reset code.
                </p>
                <input
                  type="email"
                  required
                  placeholder="Registered Email"
                  value={resetEmail}
                  onChange={(e) => setResetEmail(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm"
                />
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 rounded-lg bg-teal-700 text-white text-sm font-semibold"
                >
                  Send Reset Code
                </button>
              </form>
            ) : (
              <form onSubmit={handleForgotConfirm} className="space-y-3">
                <input
                  required
                  placeholder="6-digit Reset Code"
                  value={resetCode}
                  onChange={(e) => setResetCode(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 font-mono text-sm"
                />
                <input
                  type="password"
                  required
                  minLength={8}
                  placeholder="New Password (min 8 chars)"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm"
                />
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 rounded-lg bg-teal-700 text-white text-sm font-semibold"
                >
                  Update Password
                </button>
              </form>
            )
          ) : (
            <form onSubmit={handleAdminSubmit} className="space-y-3">
              <div className="p-3 rounded-lg bg-teal-50 border border-teal-200 text-xs text-teal-900 flex items-start gap-2">
                <ShieldCheck className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
                <div>
                  {authMeta?.hasEnvAdminPasscode
                    ? 'Server ADMIN_BOOTSTRAP_PASSCODE is configured. Enter it below to unlock the Admin Console.'
                    : authMeta?.adminClaimed
                    ? 'Admin account has been claimed. Sign in with your Administrator email and password.'
                    : 'First-Run Admin Setup: Claim the primary Administrator account now. This setup locks permanently after creation.'}
                </div>
              </div>

              {authMeta?.hasEnvAdminPasscode ? (
                <>
                  <input
                    type="email"
                    placeholder="Admin Email (optional)"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 text-sm"
                  />
                  <input
                    type="password"
                    required
                    placeholder="ADMIN_BOOTSTRAP_PASSCODE"
                    value={adminPasscode}
                    onChange={(e) => setAdminPasscode(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 text-sm"
                  />
                </>
              ) : (
                <>
                  {!authMeta?.adminClaimed && (
                    <input
                      required
                      placeholder="Administrator Name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 text-sm"
                    />
                  )}
                  <input
                    type="email"
                    required
                    placeholder="Administrator Email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 text-sm"
                  />
                  <input
                    type="password"
                    required
                    minLength={8}
                    placeholder="Password (min 8 chars)"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 text-sm"
                  />
                </>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold flex items-center justify-center gap-2"
              >
                <KeyRound className="w-4 h-4" />
                <span>
                  {authMeta?.adminClaimed && !authMeta?.hasEnvAdminPasscode
                    ? 'Sign In to Admin Console'
                    : 'Claim & Open Admin Console'}
                </span>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
