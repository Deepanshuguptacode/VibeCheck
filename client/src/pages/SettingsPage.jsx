import { useState } from 'react';
import { useAuthStore } from '../store';
import { Shield, User, Key, LogOut } from 'lucide-react';

export default function SettingsPage() {
  const { admin, logout } = useAuthStore();
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [msg, setMsg] = useState({ type: '', text: '' });
  const [saving, setSaving] = useState(false);

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      setMsg({ type: 'error', text: 'Passwords do not match' });
      return;
    }
    if (newPassword.length < 8) {
      setMsg({ type: 'error', text: 'Password must be at least 8 characters' });
      return;
    }
    setSaving(true);
    setMsg({ type: '', text: '' });
    try {
      // This endpoint could be added later
      setMsg({
        type: 'success',
        text: 'Password change support coming soon. For now, update directly in the database.',
      });
    } catch (err) {
      setMsg({ type: 'error', text: err.response?.data?.error || 'Failed to change password' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Settings</h1>
        <p className="text-gray-500 text-sm mt-1">Manage your account and preferences</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Profile Card */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
          <h3 className="text-sm font-semibold text-gray-700 flex items-center gap-2 mb-4">
            <User className="w-4 h-4" /> Profile
          </h3>
          <div className="space-y-4">
            <div>
              <label className="text-xs text-gray-500 uppercase tracking-wider">Name</label>
              <p className="text-sm font-medium text-gray-900 mt-0.5">
                {admin?.name || '-'}
              </p>
            </div>
            <div>
              <label className="text-xs text-gray-500 uppercase tracking-wider">Email</label>
              <p className="text-sm font-medium text-gray-900 mt-0.5">
                {admin?.email || '-'}
              </p>
            </div>
            <div>
              <label className="text-xs text-gray-500 uppercase tracking-wider">Role</label>
              <p className="text-sm mt-0.5">
                <span className="px-2 py-1 bg-primary-100 text-primary-700 text-xs font-medium rounded-full capitalize">
                  {admin?.role?.replace('_', ' ') || '-'}
                </span>
              </p>
            </div>
            <div>
              <label className="text-xs text-gray-500 uppercase tracking-wider">College</label>
              <p className="text-sm font-medium text-gray-900 mt-0.5">
                {admin?.collegeId || '-'}
              </p>
            </div>
          </div>
        </div>

        {/* Change Password */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
          <h3 className="text-sm font-semibold text-gray-700 flex items-center gap-2 mb-4">
            <Key className="w-4 h-4" /> Change Password
          </h3>

          {msg.text && (
            <div
              className={`px-4 py-3 rounded-lg text-sm mb-4 ${
                msg.type === 'error'
                  ? 'bg-red-50 text-red-700'
                  : 'bg-green-50 text-green-700'
              }`}
            >
              {msg.text}
            </div>
          )}

          <form onSubmit={handleChangePassword} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Current Password
              </label>
              <input
                type="password"
                value={oldPassword}
                onChange={(e) => setOldPassword(e.target.value)}
                className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none"
                required
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                New Password
              </label>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none"
                minLength={8}
                required
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Confirm New Password
              </label>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none"
                minLength={8}
                required
              />
            </div>
            <button
              type="submit"
              disabled={saving}
              className="w-full bg-primary-600 text-white py-2.5 px-4 rounded-lg font-medium hover:bg-primary-700 focus:ring-4 focus:ring-primary-200 transition-all disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Update Password'}
            </button>
          </form>
        </div>

        {/* System Info */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
          <h3 className="text-sm font-semibold text-gray-700 flex items-center gap-2 mb-4">
            <Shield className="w-4 h-4" /> System Information
          </h3>
          <div className="space-y-3">
            <div className="flex justify-between text-sm">
              <span className="text-gray-500">Version</span>
              <span className="text-gray-700 font-medium">1.0.0</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-gray-500">AI Model</span>
              <span className="text-gray-700 font-medium">Gemini 2.5 Flash (Free Tier)</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-gray-500">Database</span>
              <span className="text-gray-700 font-medium">MongoDB Atlas M0</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-gray-500">Cache</span>
              <span className="text-gray-700 font-medium">Upstash Redis (Free)</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-gray-500">Deployment</span>
              <span className="text-gray-700 font-medium">Render.com + Vercel</span>
            </div>
          </div>
        </div>

        {/* Danger Zone */}
        <div className="bg-white rounded-xl shadow-sm border border-red-200 p-6">
          <h3 className="text-sm font-semibold text-red-600 flex items-center gap-2 mb-4">
            <LogOut className="w-4 h-4" /> Session
          </h3>
          <p className="text-sm text-gray-600 mb-4">
            Log out of the admin dashboard. You will need to sign in again.
          </p>
          <button
            onClick={logout}
            className="px-4 py-2.5 border border-red-300 text-red-600 rounded-lg text-sm font-medium hover:bg-red-50 transition-colors"
          >
            Sign Out
          </button>
        </div>
      </div>
    </div>
  );
}
