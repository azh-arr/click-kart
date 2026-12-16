import React, { useState } from 'react';
import { Bell, CheckCircle2, MapPin, Plus, ShieldAlert, Trash2, User } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch, formatDateTime } from '../lib/api';
import { PWAInstallButton } from './PWAInstallButton';

export function AccountView() {
  const {
    user,
    openAuthModal,
    refreshUser,
    addresses,
    refreshAddresses,
    notifications,
    markNotificationsRead,
    showToast,
  } = useApp();

  const [name, setName] = useState(user?.name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const [verifyCode, setVerifyCode] = useState('');
  const [devVerifyHint, setDevVerifyHint] = useState<string | null>(null);

  const [addingAddr, setAddingAddr] = useState(false);
  const [addrForm, setAddrForm] = useState({
    fullName: user?.name || '',
    phone: user?.phone || '',
    line1: '',
    line2: '',
    city: '',
    state: '',
    postalCode: '',
    label: 'Home',
  });

  if (!user) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-4">
        <User className="w-12 h-12 text-teal-700 mx-auto" />
        <h1 className="font-display font-bold text-2xl">Sign in to manage your account</h1>
        <button
          onClick={() => openAuthModal('login')}
          className="px-6 py-2.5 rounded-lg bg-teal-700 text-white text-sm font-semibold"
        >
          Sign In
        </button>
      </div>
    );
  }

  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/auth/me', {
        method: 'PATCH',
        body: JSON.stringify({
          name,
          phone,
          currentPassword: newPassword ? currentPassword : undefined,
          newPassword: newPassword || undefined,
        }),
      });
      await refreshUser();
      setCurrentPassword('');
      setNewPassword('');
      showToast('Account settings updated', 'success');
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const handleResendVerify = async () => {
    const res = await apiFetch<{ devVerificationCode: string; verificationNote: string }>(
      '/api/auth/resend-verification',
      { method: 'POST' }
    );
    setDevVerifyHint(`Dev Verification Code: ${res.devVerificationCode}`);
    setVerifyCode(res.devVerificationCode);
  };

  const handleVerifyEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/auth/verify-email', { method: 'POST', body: JSON.stringify({ code: verifyCode }) });
      await refreshUser();
      setDevVerifyHint(null);
      showToast('Email verified!', 'success');
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const handleAddAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/auth/addresses', { method: 'POST', body: JSON.stringify(addrForm) });
      await refreshAddresses();
      setAddingAddr(false);
      setAddrForm({ fullName: user.name, phone: user.phone || '', line1: '', line2: '', city: '', state: '', postalCode: '', label: 'Home' });
      showToast('Address added', 'success');
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      <div>
        <h1 className="font-display font-bold text-2xl text-slate-900">Account Settings</h1>
        <p className="text-sm text-slate-500">
          {user.email} · Role: <span className="font-semibold capitalize">{user.role}</span>
        </p>
      </div>

      <PWAInstallButton variant="card" />

      {!user.emailVerified && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <ShieldAlert className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div className="text-xs text-amber-900 space-y-1">
              <div className="font-bold text-sm">Email verification pending</div>
              <p>Verify your email address to secure account recovery and order alerts.</p>
              {devVerifyHint && <p className="font-mono font-bold">{devVerifyHint}</p>}
            </div>
          </div>
          <form onSubmit={handleVerifyEmail} className="flex items-center gap-2 shrink-0">
            <input
              placeholder="6-digit code"
              value={verifyCode}
              onChange={(e) => setVerifyCode(e.target.value)}
              className="w-32 h-9 px-2.5 rounded-lg border border-amber-300 bg-white text-xs font-mono"
            />
            <button type="submit" className="px-3 py-2 rounded-lg bg-amber-700 text-white text-xs font-semibold">
              Verify
            </button>
            <button
              type="button"
              onClick={handleResendVerify}
              className="px-3 py-2 rounded-lg border border-amber-300 text-xs font-semibold text-amber-900"
            >
              Get Code
            </button>
          </form>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Profile Form */}
        <form onSubmit={handleProfileSave} className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-bold text-lg text-slate-900">Profile & Security</h2>
            {user.emailVerified && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                <CheckCircle2 className="w-4 h-4" /> Verified
              </span>
            )}
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name</label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Phone Number</label>
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div className="pt-2 border-t border-slate-100 space-y-3">
            <div className="text-xs font-semibold text-slate-600">Change Password (Optional)</div>
            <input
              type="password"
              placeholder="Current Password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-slate-300 text-sm"
            />
            <input
              type="password"
              minLength={8}
              placeholder="New Password (min 8 chars)"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <button type="submit" className="w-full py-2.5 rounded-lg bg-teal-700 text-white text-sm font-semibold">
            Save Changes
          </button>
        </form>

        {/* Saved Addresses + Notifications */}
        <div className="lg:col-span-7 space-y-6">
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold text-lg text-slate-900 flex items-center gap-2">
                <MapPin className="w-5 h-5 text-teal-700" /> Saved Delivery Addresses
              </h2>
              <button
                onClick={() => setAddingAddr((a) => !a)}
                className="text-xs font-semibold text-teal-700 hover:underline flex items-center gap-1"
              >
                <Plus className="w-4 h-4" /> Add Address
              </button>
            </div>

            {addingAddr && (
              <form onSubmit={handleAddAddress} className="bg-slate-50 rounded-xl border border-slate-200 p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  required
                  placeholder="Recipient Name"
                  value={addrForm.fullName}
                  onChange={(e) => setAddrForm((f) => ({ ...f, fullName: e.target.value }))}
                  className="h-9 px-3 rounded-lg border border-slate-300 bg-white text-sm"
                />
                <input
                  required
                  placeholder="Phone"
                  value={addrForm.phone}
                  onChange={(e) => setAddrForm((f) => ({ ...f, phone: e.target.value }))}
                  className="h-9 px-3 rounded-lg border border-slate-300 bg-white text-sm"
                />
                <input
                  required
                  placeholder="Address Line 1"
                  value={addrForm.line1}
                  onChange={(e) => setAddrForm((f) => ({ ...f, line1: e.target.value }))}
                  className="sm:col-span-2 h-9 px-3 rounded-lg border border-slate-300 bg-white text-sm"
                />
                <input
                  required
                  placeholder="City"
                  value={addrForm.city}
                  onChange={(e) => setAddrForm((f) => ({ ...f, city: e.target.value }))}
                  className="h-9 px-3 rounded-lg border border-slate-300 bg-white text-sm"
                />
                <input
                  required
                  placeholder="State"
                  value={addrForm.state}
                  onChange={(e) => setAddrForm((f) => ({ ...f, state: e.target.value }))}
                  className="h-9 px-3 rounded-lg border border-slate-300 bg-white text-sm"
                />
                <input
                  required
                  placeholder="Postal Code"
                  value={addrForm.postalCode}
                  onChange={(e) => setAddrForm((f) => ({ ...f, postalCode: e.target.value }))}
                  className="h-9 px-3 rounded-lg border border-slate-300 bg-white text-sm"
                />
                <select
                  value={addrForm.label}
                  onChange={(e) => setAddrForm((f) => ({ ...f, label: e.target.value }))}
                  className="h-9 px-3 rounded-lg border border-slate-300 bg-white text-sm"
                >
                  <option value="Home">Home</option>
                  <option value="Work">Work</option>
                </select>
                <button type="submit" className="sm:col-span-2 py-2 rounded-lg bg-teal-700 text-white text-xs font-semibold">
                  Save Delivery Address
                </button>
              </form>
            )}

            <div className="divide-y divide-slate-100">
              {addresses.map((a) => (
                <div key={a.id} className="py-3 flex items-start justify-between gap-4">
                  <div className="text-xs">
                    <div className="font-semibold text-slate-900">
                      {a.fullName} · {a.label} {a.isDefault ? '(Default)' : ''}
                    </div>
                    <div className="text-slate-600 mt-0.5">
                      {a.line1}, {a.city}, {a.state} — {a.postalCode}
                    </div>
                    <div className="text-slate-500 font-mono mt-0.5">{a.phone}</div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {!a.isDefault && (
                      <button
                        onClick={async () => {
                          await apiFetch(`/api/auth/addresses/${a.id}/default`, { method: 'PATCH' });
                          await refreshAddresses();
                        }}
                        className="text-xs text-teal-700 hover:underline font-medium"
                      >
                        Set Default
                      </button>
                    )}
                    <button
                      onClick={async () => {
                        await apiFetch(`/api/auth/addresses/${a.id}`, { method: 'DELETE' });
                        await refreshAddresses();
                      }}
                      aria-label="Delete address"
                      className="p-1.5 text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
              {addresses.length === 0 && <p className="text-xs text-slate-500 py-2">No saved addresses yet.</p>}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold text-lg text-slate-900 flex items-center gap-2">
                <Bell className="w-5 h-5 text-teal-700" /> Recent Notifications
              </h2>
              <button onClick={markNotificationsRead} className="text-xs font-semibold text-teal-700 hover:underline">
                Mark All Read
              </button>
            </div>
            <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
              {notifications.map((n) => (
                <div key={n.id} className="py-3 flex justify-between gap-4 text-xs">
                  <div>
                    <div className={`font-semibold ${n.isRead ? 'text-slate-700' : 'text-slate-900'}`}>{n.title}</div>
                    <div className="text-slate-600 mt-0.5">{n.message}</div>
                  </div>
                  <span className="text-slate-400 font-mono shrink-0">{formatDateTime(n.createdAt)}</span>
                </div>
              ))}
              {notifications.length === 0 && <p className="text-xs text-slate-500">No notifications yet.</p>}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
