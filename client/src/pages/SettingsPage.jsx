import { useState, useEffect, useRef, useCallback } from 'react';
import { useAuthStore } from '../store';
import { ruleEngineAPI } from '../services/api';
import { Shield, User, Key, LogOut, Clock, Zap, Play, RotateCcw, CheckCircle, XCircle, AlertTriangle } from 'lucide-react';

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

  // ── Rule Engine & Time Override State ──
  const [timeOverride, setTimeOverride] = useState(null);
  const [customTime, setCustomTime] = useState('');
  const [ruleStatus, setRuleStatus] = useState(null);
  const [ruleMsg, setRuleMsg] = useState({ type: '', text: '' });
  const [evaluating, setEvaluating] = useState(false);

  // ── Live Clock — ticks locally using offset from server ──
  // _offsetMs = server's getCurrentTime() minus client's Date.now() at sync point
  const clockOffsetRef = useRef(0);
  const [liveClock, setLiveClock] = useState(null); // IST Date display string

  // Sync offset from any server response that includes serverTimeUTC
  const syncClockOffset = useCallback((serverTimeUTC) => {
    if (!serverTimeUTC) return;
    const serverMs = new Date(serverTimeUTC).getTime();
    clockOffsetRef.current = serverMs - Date.now();
  }, []);

  // Tick the clock every second
  useEffect(() => {
    const tick = () => {
      const serverNow = new Date(Date.now() + clockOffsetRef.current);
      // Convert to IST
      const ist = new Date(serverNow.getTime() + 5.5 * 60 * 60 * 1000);
      const h = ist.getUTCHours();
      const m = ist.getUTCMinutes();
      const s = ist.getUTCSeconds();
      const h12 = h % 12 || 12;
      const ampm = h >= 12 ? 'PM' : 'AM';
      const dayNames = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
      const monthNames = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
      setLiveClock({
        time: `${h12}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')} ${ampm}`,
        date: `${ist.getUTCDate()} ${monthNames[ist.getUTCMonth()]} ${ist.getUTCFullYear()}`,
        day: dayNames[ist.getUTCDay()],
        h24: `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}`,
      });
    };
    tick(); // immediate first tick
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    fetchRuleEngineStatus();
  }, []);

  const fetchRuleEngineStatus = async () => {
    try {
      const [overrideRes, statusRes] = await Promise.all([
        ruleEngineAPI.getTimeOverride(),
        ruleEngineAPI.getStatus(),
      ]);
      setTimeOverride(overrideRes.data);
      setRuleStatus(statusRes.data);
      // Sync live clock from server time
      syncClockOffset(overrideRes.data?.serverTimeUTC);
    } catch (err) {
      console.warn('Rule engine status fetch failed:', err.message);
    }
  };

  const handleSetTimeOverride = async () => {
    try {
      if (!customTime) return;
      // datetime-local gives "YYYY-MM-DDTHH:mm" with no timezone.
      // Treat it as IST (UTC+5:30) so the server gets the correct UTC time.
      const istIso = new Date(customTime + ':00+05:30').toISOString();
      const res = await ruleEngineAPI.setTimeOverride(istIso);
      setTimeOverride(res.data);
      syncClockOffset(res.data?.serverTimeUTC);
      setRuleMsg({ type: 'success', text: `Time overridden — clock now running from ${new Date(istIso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST` });
      fetchRuleEngineStatus();
    } catch (err) {
      setRuleMsg({ type: 'error', text: 'Failed to set time override' });
    }
  };

  const handleClearTimeOverride = async () => {
    try {
      const res = await ruleEngineAPI.clearTimeOverride();
      setTimeOverride(res.data);
      syncClockOffset(res.data?.serverTimeUTC);
      setCustomTime('');
      setRuleMsg({ type: 'success', text: 'Time override cleared — using real time' });
      fetchRuleEngineStatus();
    } catch (err) {
      setRuleMsg({ type: 'error', text: 'Failed to clear time override' });
    }
  };

  const handleEvaluateAll = async () => {
    setEvaluating(true);
    setRuleMsg({ type: '', text: '' });
    try {
      const res = await ruleEngineAPI.evaluateAll();
      const d = res.data;
      setRuleMsg({
        type: 'success',
        text: `Evaluation complete: ${d.usersEvaluated} users checked, ${d.rulesFired} rules fired (${d.elapsed}ms)`,
      });
      fetchRuleEngineStatus();
    } catch (err) {
      setRuleMsg({ type: 'error', text: 'Evaluation failed: ' + (err.response?.data?.error || err.message) });
    } finally {
      setEvaluating(false);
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

      {/* ═══ Rule Engine & Time Override Section ═══ */}
      <div className="mt-8">
        <h2 className="text-lg font-bold text-gray-900 mb-1">Rule Engine & Time Override</h2>
        <p className="text-gray-500 text-sm mb-4">Test the proactive messaging system by overriding the current time</p>

        {ruleMsg.text && (
          <div className={`px-4 py-3 rounded-lg text-sm mb-4 flex items-center gap-2 ${
            ruleMsg.type === 'error' ? 'bg-red-50 text-red-700' : 'bg-green-50 text-green-700'
          }`}>
            {ruleMsg.type === 'error' ? <XCircle className="w-4 h-4" /> : <CheckCircle className="w-4 h-4" />}
            {ruleMsg.text}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Time Override Card */}
          <div className="bg-white rounded-xl shadow-sm border border-amber-200 p-6">
            <h3 className="text-sm font-semibold text-amber-700 flex items-center gap-2 mb-4">
              <Clock className="w-4 h-4" /> Server Clock & Time Override
            </h3>

            {/* ── Live Server Clock ── */}
            {liveClock && (
              <div className={`rounded-xl p-4 mb-4 text-center border ${
                timeOverride?.usingRealTime === false
                  ? 'bg-amber-50 border-amber-300'
                  : 'bg-gradient-to-r from-indigo-50 to-purple-50 border-indigo-200'
              }`}>
                <div className="text-3xl font-mono font-bold tracking-wider text-gray-900">
                  {liveClock.time}
                </div>
                <div className="text-sm text-gray-500 mt-1">
                  {liveClock.day}, {liveClock.date}
                </div>
                <div className="mt-2 flex items-center justify-center gap-2">
                  {timeOverride?.usingRealTime === false ? (
                    <span className="px-2 py-0.5 bg-amber-100 text-amber-700 text-[11px] font-semibold rounded-full flex items-center gap-1 animate-pulse">
                      <AlertTriangle className="w-3 h-3" /> TIME OVERRIDDEN
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 bg-green-100 text-green-700 text-[11px] font-semibold rounded-full">
                      LIVE
                    </span>
                  )}
                  <span className="text-[11px] text-gray-400">IST (UTC+5:30)</span>
                </div>
              </div>
            )}

            <div className="space-y-4">
              {ruleStatus && (
                <div className="bg-gray-50 rounded-lg p-3 text-sm">
                  <div className="flex justify-between">
                    <span className="text-gray-500">Server IST:</span>
                    <span className="font-mono font-medium">{liveClock?.h24 || ruleStatus.currentIST}</span>
                  </div>
                  <div className="flex justify-between mt-1">
                    <span className="text-gray-500">Date:</span>
                    <span className="font-mono font-medium">{ruleStatus.date}</span>
                  </div>
                  <div className="flex justify-between mt-1">
                    <span className="text-gray-500">DND:</span>
                    <span className={`font-medium ${ruleStatus.isDND ? 'text-red-600' : 'text-green-600'}`}>
                      {ruleStatus.isDND ? 'Active (no messages)' : 'Inactive'}
                    </span>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Set Custom Date/Time</label>
                <input
                  type="datetime-local"
                  value={customTime}
                  onChange={(e) => setCustomTime(e.target.value)}
                  className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-amber-500 focus:border-transparent outline-none text-sm"
                />
              </div>

              <div className="flex gap-2">
                <button
                  onClick={handleSetTimeOverride}
                  disabled={!customTime}
                  className="flex-1 bg-amber-500 text-white py-2 px-4 rounded-lg text-sm font-medium hover:bg-amber-600 disabled:opacity-50 transition-colors"
                >
                  Set Override
                </button>
                <button
                  onClick={handleClearTimeOverride}
                  className="flex-1 border border-gray-300 text-gray-700 py-2 px-4 rounded-lg text-sm font-medium hover:bg-gray-50 transition-colors flex items-center justify-center gap-1"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Reset to Real Time
                </button>
              </div>
            </div>
          </div>

          {/* Rule Engine Card */}
          <div className="bg-white rounded-xl shadow-sm border border-indigo-200 p-6">
            <h3 className="text-sm font-semibold text-indigo-700 flex items-center gap-2 mb-4">
              <Zap className="w-4 h-4" /> Rule Engine
            </h3>

            {ruleStatus && (
              <div className="space-y-3 mb-4">
                <div className="bg-gray-50 rounded-lg p-3 text-sm">
                  <div className="flex justify-between">
                    <span className="text-gray-500">Total Rules:</span>
                    <span className="font-medium">{ruleStatus.totalRules}</span>
                  </div>
                  <div className="flex justify-between mt-1">
                    <span className="text-gray-500">Enabled:</span>
                    <span className="font-medium text-green-600">{ruleStatus.enabledRules}</span>
                  </div>
                  <div className="flex justify-between mt-1">
                    <span className="text-gray-500">Max Messages/Day:</span>
                    <span className="font-medium">{ruleStatus.config?.max_messages_per_day}</span>
                  </div>
                  <div className="flex justify-between mt-1">
                    <span className="text-gray-500">Min Gap:</span>
                    <span className="font-medium">{ruleStatus.config?.min_gap_minutes} min</span>
                  </div>
                  <div className="flex justify-between mt-1">
                    <span className="text-gray-500">Eval Interval:</span>
                    <span className="font-medium">Every {ruleStatus.config?.evaluation_interval_minutes} min</span>
                  </div>
                  <div className="flex justify-between mt-1">
                    <span className="text-gray-500">DND Hours:</span>
                    <span className="font-medium">{ruleStatus.config?.dnd_hours?.start}:00 - {ruleStatus.config?.dnd_hours?.end}:00</span>
                  </div>
                </div>
              </div>
            )}

            <button
              onClick={handleEvaluateAll}
              disabled={evaluating}
              className="w-full bg-indigo-600 text-white py-2.5 px-4 rounded-lg text-sm font-medium hover:bg-indigo-700 disabled:opacity-50 transition-colors flex items-center justify-center gap-2"
            >
              {evaluating ? (
                <>
                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  Evaluating...
                </>
              ) : (
                <>
                  <Play className="w-4 h-4" /> Run Rule Engine Now
                </>
              )}
            </button>
            <p className="text-xs text-gray-400 mt-2 text-center">
              Manually triggers rule evaluation for all active users
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
