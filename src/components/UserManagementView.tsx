import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Loader2,
  RefreshCw,
  Save,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import type { Language } from '../i18n/translations';
import {
  ADMIN_PERMISSION_LABELS,
  ALL_ADMIN_PERMISSIONS,
  type AdminPermission,
  type AdminSession,
  type AdminUserRecord,
} from '../types/portal';
import {
  createAdminUser,
  deleteAdminUser,
  fetchAdminUsers,
  resetAdminUserPassword,
  updateAdminUser,
} from '../utils/api';

interface UserManagementViewProps {
  language: Language;
  session: AdminSession;
}

const DEFAULT_USER_PERMISSIONS: AdminPermission[] = [
  'view_reports',
  'view_screenshots',
  'update_status',
];

export function UserManagementView({ language, session }: UserManagementViewProps) {
  const isHi = language === 'hi';
  const [users, setUsers] = useState<AdminUserRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Create form state
  const [newUsername, setNewUsername] = useState('');
  const [newDisplayName, setNewDisplayName] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newActive, setNewActive] = useState(true);
  const [newPermissions, setNewPermissions] = useState<AdminPermission[]>(DEFAULT_USER_PERMISSIONS);
  const [isCreating, setIsCreating] = useState(false);

  // Inline edit drafts keyed by username
  const [drafts, setDrafts] = useState<
    Record<string, { permissions: AdminPermission[]; active: boolean }>
  >({});
  const [savingUser, setSavingUser] = useState<string | null>(null);

  // Password reset state
  const [resetTarget, setResetTarget] = useState<string | null>(null);
  const [resetCurrentPassword, setResetCurrentPassword] = useState('');
  const [resetPasswordValue, setResetPasswordValue] = useState('');
  const [resetConfirmPassword, setResetConfirmPassword] = useState('');
  const [isResetting, setIsResetting] = useState(false);

  // Delete confirmation state
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const loadUsers = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetchAdminUsers(session);
      if (!res.success || !res.data) {
        setBanner({
          type: 'err',
          text:
            res.error ??
            (isHi ? 'यूज़र सूची लोड नहीं हो सकी।' : 'Could not load admin users.'),
        });
        return;
      }
      setUsers(res.data);
      const nextDrafts: Record<string, { permissions: AdminPermission[]; active: boolean }> = {};
      for (const u of res.data) {
        nextDrafts[u.username] = {
          permissions: [...u.permissions],
          active: u.active,
        };
      }
      setDrafts(nextDrafts);
    } finally {
      setIsLoading(false);
    }
  }, [session, isHi]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const toggleNewPermission = (perm: AdminPermission) => {
    setNewPermissions((prev) =>
      prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm],
    );
  };

  const toggleDraftPermission = (username: string, perm: AdminPermission) => {
    setDrafts((prev) => {
      const existing = prev[username] ?? { permissions: [], active: true };
      const has = existing.permissions.includes(perm);
      return {
        ...prev,
        [username]: {
          ...existing,
          permissions: has
            ? existing.permissions.filter((p) => p !== perm)
            : [...existing.permissions, perm],
        },
      };
    });
  };

  const toggleDraftActive = (username: string) => {
    setDrafts((prev) => {
      const existing = prev[username] ?? { permissions: [], active: true };
      return {
        ...prev,
        [username]: {
          ...existing,
          active: !existing.active,
        },
      };
    });
  };

  const handleCreateUser = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isCreating) return;
    setBanner(null);

    if (newPassword.length < 8) {
      setBanner({
        type: 'err',
        text: isHi
          ? 'पासवर्ड कम से कम 8 अक्षरों का होना चाहिए।'
          : 'Password must be at least 8 characters long.',
      });
      return;
    }

    setIsCreating(true);
    try {
      const res = await createAdminUser(session, {
        username: newUsername.trim(),
        displayName: newDisplayName.trim() || newUsername.trim(),
        password: newPassword,
        permissions: newPermissions,
        active: newActive,
      });
      if (!res.success || !res.data) {
        setBanner({
          type: 'err',
          text: res.error ?? (isHi ? 'यूज़र नहीं बन सका।' : 'Could not create user.'),
        });
        return;
      }
      setNewUsername('');
      setNewDisplayName('');
      setNewPassword('');
      setNewActive(true);
      setNewPermissions(DEFAULT_USER_PERMISSIONS);
      setBanner({
        type: 'ok',
        text: isHi
          ? `नया यूज़र "${res.data.username}" सफलतापूर्वक बनाया गया।`
          : `User "${res.data.username}" created successfully.`,
      });
      await loadUsers();
    } finally {
      setIsCreating(false);
    }
  };

  const handleSaveUserAccess = async (user: AdminUserRecord) => {
    const draft = drafts[user.username];
    if (!draft) return;
    setSavingUser(user.username);
    setBanner(null);
    try {
      const res = await updateAdminUser(session, {
        username: user.username,
        displayName: user.displayName,
        permissions: draft.permissions,
        active: draft.active,
      });
      if (!res.success) {
        setBanner({
          type: 'err',
          text: res.error ?? (isHi ? 'अनुमतियाँ अपडेट नहीं हो सकीं।' : 'Failed to update access.'),
        });
        return;
      }
      setBanner({
        type: 'ok',
        text: isHi
          ? `"${user.username}" के अधिकार सफलतापूर्वक सहेजे गए।`
          : `Updated access rights for "${user.username}".`,
      });
      await loadUsers();
    } finally {
      setSavingUser(null);
    }
  };

  const handleResetPassword = async (username: string, isPrimaryTarget: boolean) => {
    if (isPrimaryTarget && !resetCurrentPassword) {
      setBanner({
        type: 'err',
        text: isHi
          ? 'सुपर एडमिन पासवर्ड बदलने के लिए वर्तमान पासवर्ड दर्ज करें।'
          : 'Enter your current password to change the Super Admin password.',
      });
      return;
    }
    if (resetPasswordValue.length < 8) {
      setBanner({
        type: 'err',
        text: isHi
          ? 'नया पासवर्ड कम से कम 8 अक्षरों का होना चाहिए।'
          : 'New password must be at least 8 characters long.',
      });
      return;
    }
    if (isPrimaryTarget && resetPasswordValue !== resetConfirmPassword) {
      setBanner({
        type: 'err',
        text: isHi
          ? 'नया पासवर्ड और पुष्टि पासवर्ड मेल नहीं खा रहे हैं।'
          : 'New password and confirm password do not match.',
      });
      return;
    }
    setIsResetting(true);
    setBanner(null);
    try {
      const res = await resetAdminUserPassword(
        session,
        username,
        resetPasswordValue,
        isPrimaryTarget ? resetCurrentPassword : undefined,
      );
      if (!res.success) {
        setBanner({
          type: 'err',
          text:
            res.error ?? (isHi ? 'पासवर्ड बदला नहीं जा सका।' : 'Could not change password.'),
        });
        return;
      }
      setResetTarget(null);
      setResetCurrentPassword('');
      setResetPasswordValue('');
      setResetConfirmPassword('');
      setBanner({
        type: 'ok',
        text: isHi
          ? `"${username}" का पासवर्ड सफलतापूर्वक बदल दिया गया।`
          : `Password updated for "${username}".`,
      });
    } finally {
      setIsResetting(false);
    }
  };

  const handleDeleteUser = async (username: string) => {
    setIsDeleting(true);
    setBanner(null);
    try {
      const res = await deleteAdminUser(session, username);
      if (!res.success) {
        setBanner({
          type: 'err',
          text: res.error ?? (isHi ? 'यूज़र हटाया नहीं जा सका।' : 'Could not delete user.'),
        });
        return;
      }
      setDeleteTarget(null);
      setBanner({
        type: 'ok',
        text: isHi
          ? `यूज़र "${username}" हटा दिया गया।`
          : `User "${username}" deleted.`,
      });
      await loadUsers();
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      {banner && (
        <div
          role={banner.type === 'err' ? 'alert' : 'status'}
          className={`flex items-start gap-2.5 rounded-lg border p-3.5 text-sm ${
            banner.type === 'ok'
              ? 'bg-[#EEF7F2] border-emerald-200 text-[#145C36]'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          {banner.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          )}
          <span>{banner.text}</span>
        </div>
      )}

      {/* Create New User */}
      <form
        onSubmit={handleCreateUser}
        className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5"
      >
        <div className="flex items-center gap-2.5 pb-3 border-b border-slate-200">
          <UserPlus className="w-5 h-5 text-[#0F2A4A]" aria-hidden="true" />
          <div>
            <h2 className="text-base font-bold text-[#0F2A4A]">
              {isHi ? 'नया यूज़र बनाएँ' : 'Create New User'}
            </h2>
            <p className="text-xs text-slate-600">
              {isHi
                ? 'चेकबॉक्स चुनकर यूज़र के अधिकार (access) तय करें। पासवर्ड सुरक्षित रूप से हैश होकर सेव होता है।'
                : 'Select checkboxes below to grant specific permissions. Passwords are stored securely hashed.'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label
              htmlFor="new-user-username"
              className="block text-xs font-semibold text-slate-800 mb-1"
            >
              {isHi ? 'यूज़रनेम *' : 'Username *'}
            </label>
            <input
              id="new-user-username"
              type="text"
              required
              placeholder="e.g., reviewer1"
              value={newUsername}
              onChange={(e) => setNewUsername(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 min-h-[42px] focus:border-[#0F2A4A] focus:outline-none focus:ring-2 focus:ring-[#163A66]/20"
            />
          </div>

          <div>
            <label
              htmlFor="new-user-display"
              className="block text-xs font-semibold text-slate-800 mb-1"
            >
              {isHi ? 'पूरा नाम / पद' : 'Display Name'}
            </label>
            <input
              id="new-user-display"
              type="text"
              placeholder={isHi ? 'जैसे: Block Nodal Officer' : 'e.g., Block Nodal Officer'}
              value={newDisplayName}
              onChange={(e) => setNewDisplayName(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 min-h-[42px] focus:border-[#0F2A4A] focus:outline-none focus:ring-2 focus:ring-[#163A66]/20"
            />
          </div>

          <div>
            <label
              htmlFor="new-user-password"
              className="block text-xs font-semibold text-slate-800 mb-1"
            >
              {isHi ? 'पासवर्ड (न्यूनतम 8 अक्षर) *' : 'Password (min 8 chars) *'}
            </label>
            <input
              id="new-user-password"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              placeholder="••••••••"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 min-h-[42px] focus:border-[#0F2A4A] focus:outline-none focus:ring-2 focus:ring-[#163A66]/20"
            />
          </div>
        </div>

        <div>
          <div className="text-xs font-semibold text-slate-800 mb-2">
            {isHi ? 'अधिकार चुनें (Permissions)' : 'Assign Permissions'}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {ALL_ADMIN_PERMISSIONS.map((perm) => (
              <label
                key={perm}
                className="flex items-start gap-2 rounded-md border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-xs text-slate-800 cursor-pointer hover:border-[#163A66]"
              >
                <input
                  type="checkbox"
                  checked={newPermissions.includes(perm)}
                  onChange={() => toggleNewPermission(perm)}
                  className="mt-0.5 h-4 w-4 accent-[#0F2A4A]"
                />
                <span>{ADMIN_PERMISSION_LABELS[perm][language]}</span>
              </label>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={newActive}
              onChange={(e) => setNewActive(e.target.checked)}
              className="h-4 w-4 accent-[#145C36]"
            />
            {isHi ? 'खाता सक्रिय रखें (Active)' : 'Account active'}
          </label>

          <button
            type="submit"
            disabled={isCreating}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#0F2A4A] rounded-md hover:bg-[#163A66] disabled:opacity-65 min-h-[42px]"
          >
            {isCreating ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <UserPlus className="w-4 h-4" aria-hidden="true" />
            )}
            {isHi ? 'यूज़र बनाएँ' : 'Create User'}
          </button>
        </div>
      </form>

      {/* Existing Users List */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 bg-[#F8FAFC] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-[#0F2A4A]" aria-hidden="true" />
            <h2 className="text-sm font-bold text-[#0F2A4A]">
              {isHi ? 'पंजीकृत यूज़र व अधिकार नियंत्रण' : 'Registered Users & Access Control'}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => void loadUsers()}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#163A66] hover:underline"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            {isHi ? 'रिफ़्रेश' : 'Refresh'}
          </button>
        </div>

        <div className="divide-y divide-slate-200">
          {isLoading && users.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              {isHi ? 'यूज़र सूची लोड हो रही है…' : 'Loading users…'}
            </div>
          ) : users.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              {isHi ? 'कोई यूज़र नहीं मिला।' : 'No users found.'}
            </div>
          ) : (
            users.map((user) => {
              const isPrimary = Boolean(user.isPrimarySuperAdmin) || user.role === 'super_admin';
              const draft = drafts[user.username] ?? {
                permissions: user.permissions,
                active: user.active,
              };
              const isSaving = savingUser === user.username;

              return (
                <div key={user.username} className="p-5 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-bold text-[#0F2A4A]">
                          {user.username}
                        </span>
                        {user.displayName && user.displayName !== user.username && (
                          <span className="text-xs text-slate-600">({user.displayName})</span>
                        )}
                        {isPrimary ? (
                          <span className="inline-flex items-center gap-1 rounded bg-[#E8EEF5] px-2 py-0.5 text-[11px] font-bold text-[#0F2A4A]">
                            <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                            Super Admin
                          </span>
                        ) : (
                          <span
                            className={`text-[11px] font-semibold ${
                              draft.active ? 'text-[#145C36]' : 'text-red-700'
                            }`}
                          >
                            {draft.active
                              ? isHi
                                ? 'सक्रिय'
                                : 'Active'
                              : isHi
                                ? 'निष्क्रिय'
                                : 'Disabled'}
                          </span>
                        )}
                      </div>
                      {isPrimary && (
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          {isHi
                            ? 'मुख्य सुपर एडमिन — सभी अधिकार सुरक्षित हैं। इसे हटाया नहीं जा सकता।'
                            : 'Primary Super Admin — full access retained permanently and cannot be deleted.'}
                        </p>
                      )}
                    </div>

                    {isPrimary ? (
                      session.role === 'super_admin' && (
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setResetTarget(resetTarget === user.username ? null : user.username);
                              setResetCurrentPassword('');
                              setResetPasswordValue('');
                              setResetConfirmPassword('');
                            }}
                            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                            {isHi ? 'पासवर्ड बदलें' : 'Change Password'}
                          </button>
                        </div>
                      )
                    ) : (
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 mr-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={draft.active}
                            onChange={() => toggleDraftActive(user.username)}
                            className="h-4 w-4 accent-[#145C36]"
                          />
                          {isHi ? 'सक्रिय' : 'Active'}
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            setResetTarget(resetTarget === user.username ? null : user.username);
                            setResetCurrentPassword('');
                            setResetPasswordValue('');
                            setResetConfirmPassword('');
                          }}
                          className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                          {isHi ? 'पासवर्ड बदलें' : 'Change Password'}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setDeleteTarget(deleteTarget === user.username ? null : user.username)
                          }
                          className="inline-flex items-center gap-1.5 rounded-md border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          {isHi ? 'हटाएँ' : 'Delete'}
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Permission checkboxes */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                    {ALL_ADMIN_PERMISSIONS.map((perm) => (
                      <label
                        key={perm}
                        className={`flex items-start gap-2 rounded border px-2.5 py-1.5 text-xs ${
                          isPrimary
                            ? 'border-slate-200 bg-slate-50 text-slate-600'
                            : 'border-slate-200 bg-white text-slate-800 cursor-pointer hover:border-[#163A66]'
                        }`}
                      >
                        <input
                          type="checkbox"
                          disabled={isPrimary}
                          checked={isPrimary || draft.permissions.includes(perm)}
                          onChange={() => toggleDraftPermission(user.username, perm)}
                          className="mt-0.5 h-4 w-4 accent-[#0F2A4A]"
                        />
                        <span>{ADMIN_PERMISSION_LABELS[perm][language]}</span>
                      </label>
                    ))}
                  </div>

                  {!isPrimary && (
                    <div className="flex flex-wrap items-center justify-end gap-2">
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => void handleSaveUserAccess(user)}
                        className="inline-flex items-center gap-1.5 rounded-md bg-[#0F2A4A] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#163A66] disabled:opacity-60"
                      >
                        {isSaving ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Save className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        {isHi ? 'अधिकार सहेजें' : 'Save Access'}
                      </button>
                    </div>
                  )}

                  {/* Inline Reset Password panel */}
                  {resetTarget === user.username && (
                    <div className="space-y-2.5 rounded-lg border border-amber-200 bg-amber-50 p-3">
                      <div
                        className={`grid grid-cols-1 gap-2.5 ${
                          isPrimary ? 'sm:grid-cols-3' : 'sm:grid-cols-1'
                        }`}
                      >
                        {isPrimary && (
                          <input
                            type="password"
                            autoComplete="current-password"
                            placeholder={
                              isHi ? 'वर्तमान पासवर्ड *' : 'Current password *'
                            }
                            value={resetCurrentPassword}
                            onChange={(e) => setResetCurrentPassword(e.target.value)}
                            className="rounded-md border border-amber-300 bg-white px-3 py-1.5 text-xs text-slate-900 min-h-[36px]"
                          />
                        )}
                        <input
                          type="password"
                          minLength={8}
                          autoComplete="new-password"
                          placeholder={
                            isHi
                              ? `${user.username} के लिए नया पासवर्ड (न्यूनतम 8 अक्षर)`
                              : `New password for ${user.username} (min 8 chars)`
                          }
                          value={resetPasswordValue}
                          onChange={(e) => setResetPasswordValue(e.target.value)}
                          className="rounded-md border border-amber-300 bg-white px-3 py-1.5 text-xs text-slate-900 min-h-[36px]"
                        />
                        {isPrimary && (
                          <input
                            type="password"
                            minLength={8}
                            autoComplete="new-password"
                            placeholder={
                              isHi ? 'नया पासवर्ड दोबारा लिखें *' : 'Confirm new password *'
                            }
                            value={resetConfirmPassword}
                            onChange={(e) => setResetConfirmPassword(e.target.value)}
                            className="rounded-md border border-amber-300 bg-white px-3 py-1.5 text-xs text-slate-900 min-h-[36px]"
                          />
                        )}
                      </div>
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          disabled={isResetting}
                          onClick={() => void handleResetPassword(user.username, isPrimary)}
                          className="inline-flex items-center gap-1.5 rounded-md bg-[#0F2A4A] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#163A66] disabled:opacity-60"
                        >
                          {isResetting && (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                          )}
                          {isHi ? 'पासवर्ड अपडेट करें' : 'Update Password'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setResetTarget(null);
                            setResetCurrentPassword('');
                            setResetPasswordValue('');
                            setResetConfirmPassword('');
                          }}
                          className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
                        >
                          {isHi ? 'रद्द करें' : 'Cancel'}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Inline Delete confirmation */}
                  {deleteTarget === user.username && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-900">
                      <span>
                        {isHi
                          ? `क्या आप वाकई "${user.username}" को स्थायी रूप से हटाना चाहते हैं?`
                          : `Are you sure you want to permanently delete "${user.username}"?`}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={isDeleting}
                          onClick={() => void handleDeleteUser(user.username)}
                          className="rounded-md bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60"
                        >
                          {isHi ? 'हाँ, हटाएँ' : 'Yes, Delete'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(null)}
                          className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
                        >
                          {isHi ? 'रद्द करें' : 'Cancel'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
