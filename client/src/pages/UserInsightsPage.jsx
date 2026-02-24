import { useState, useEffect, useCallback } from 'react';
import { insightsAPI } from '../services/api';
import RulesTab from '../components/RulesTab';
import {
  Brain,
  Clock,
  Bell,
  User,
  ChevronRight,
  ArrowLeft,
  Zap,
  Moon,
  Sun,
  BookOpen,
  Heart,
  Target,
  Gamepad2,
  Users,
  AlertTriangle,
  Settings2,
  ToggleLeft,
  ToggleRight,
  XCircle,
  RefreshCw,
  BarChart3,
  TrendingUp,
  Briefcase,
  GraduationCap,
  Gauge,
  StickyNote,
  FlaskConical,
  FileText,
  Calendar,
  Building2,
  Code2,
  Layers,
  Trash2,
  CalendarClock,
  CalendarDays,
  Bot,
  Sparkles,
  Home,
  CheckCircle,
  ScrollText,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  Radar,
} from 'recharts';

const COLORS = ['#6366f1', '#8b5cf6', '#a78bfa', '#c4b5fd', '#ddd6fe', '#ede9fe', '#f5f3ff', '#ec4899', '#f97316', '#22c55e'];

const CATEGORY_ICONS = {
  personal_info: User,
  academic: BookOpen,
  daily_routine: Clock,
  social: Users,
  interests: Gamepad2,
  struggles: AlertTriangle,
  goals: Target,
  preferences: Settings2,
  health: Heart,
  custom: Zap,
};

const CATEGORY_COLORS = {
  personal_info: 'bg-blue-100 text-blue-700',
  academic: 'bg-purple-100 text-purple-700',
  daily_routine: 'bg-amber-100 text-amber-700',
  social: 'bg-pink-100 text-pink-700',
  interests: 'bg-green-100 text-green-700',
  struggles: 'bg-red-100 text-red-700',
  goals: 'bg-indigo-100 text-indigo-700',
  preferences: 'bg-gray-100 text-gray-700',
  health: 'bg-emerald-100 text-emerald-700',
  custom: 'bg-orange-100 text-orange-700',
};

const PATTERN_ICONS = {
  active_hours: Zap,
  sleep_time: Moon,
  wake_time: Sun,
  study_time: BookOpen,
  stress_peak: AlertTriangle,
  chat_peak: Heart,
  inactive_gap: Clock,
};

function formatHour(hour) {
  if (hour === 0) return '12 AM';
  if (hour === 12) return '12 PM';
  return hour > 12 ? `${hour - 12} PM` : `${hour} AM`;
}

function formatTimeAgo(date) {
  if (!date) return 'N/A';
  const diff = Date.now() - new Date(date).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

// ── Stats Overview Component ──
function StatsOverview({ stats }) {
  if (!stats) return null;

  const statCards = [
    { label: 'Total Memories', value: stats.totalMemories, icon: Brain, color: 'text-purple-600 bg-purple-50' },
    { label: 'Time Patterns', value: stats.totalPatterns, icon: Clock, color: 'text-blue-600 bg-blue-50' },
    { label: 'Pending Triggers', value: stats.pendingTriggers, icon: Bell, color: 'text-amber-600 bg-amber-50' },
    { label: 'Triggers Sent', value: stats.sentTriggers, icon: TrendingUp, color: 'text-green-600 bg-green-50' },
  ];

  return (
    <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
      {statCards.map(({ label, value, icon: Icon, color }) => (
        <div key={label} className="bg-white rounded-xl border border-gray-200 p-5">
          <div className="flex items-center gap-3">
            <div className={`p-2.5 rounded-lg ${color}`}>
              <Icon className="w-5 h-5" />
            </div>
            <div>
              <p className="text-2xl font-bold text-gray-900">{value}</p>
              <p className="text-sm text-gray-500">{label}</p>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

// ── Category Distribution Chart ──
function CategoryChart({ data }) {
  if (!data || data.length === 0) return null;

  const chartData = data.map(d => ({
    name: d._id.replace(/_/g, ' '),
    count: d.count,
  }));

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-5">
      <h3 className="text-sm font-semibold text-gray-700 mb-4">Memory Categories</h3>
      <ResponsiveContainer width="100%" height={250}>
        <BarChart data={chartData}>
          <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
          <XAxis dataKey="name" tick={{ fontSize: 11 }} />
          <YAxis tick={{ fontSize: 11 }} />
          <Tooltip />
          <Bar dataKey="count" fill="#8b5cf6" radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

// ── Pattern Distribution Chart ──
function PatternChart({ data }) {
  if (!data || data.length === 0) return null;

  const chartData = data.map(d => ({
    name: d._id.replace(/_/g, ' '),
    count: d.count,
    confidence: Math.round((d.avgConfidence || 0) * 100),
  }));

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-5">
      <h3 className="text-sm font-semibold text-gray-700 mb-4">Pattern Types</h3>
      <ResponsiveContainer width="100%" height={250}>
        <PieChart>
          <Pie data={chartData} cx="50%" cy="50%" outerRadius={90} dataKey="count" nameKey="name" label={({ name, count }) => `${name}: ${count}`}>
            {chartData.map((_, i) => (
              <Cell key={i} fill={COLORS[i % COLORS.length]} />
            ))}
          </Pie>
          <Tooltip />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}

// ── User List Component ──
function UserList({ users, onSelect }) {
  return (
    <div className="bg-white rounded-xl border border-gray-200">
      <div className="p-4 border-b border-gray-100">
        <h3 className="text-sm font-semibold text-gray-700">Users with Memory Data</h3>
      </div>
      <div className="divide-y divide-gray-50 max-h-[500px] overflow-y-auto">
        {users.map((user) => (
          <button
            key={user._id}
            onClick={() => onSelect(user._id)}
            className="w-full flex items-center gap-3 px-4 py-3 hover:bg-gray-50 transition-colors text-left"
          >
            <div className="w-9 h-9 bg-gradient-to-br from-purple-400 to-indigo-500 rounded-full flex items-center justify-center">
              <span className="text-xs font-bold text-white">
                {user.anonymizedId?.substring(0, 2).toUpperCase()}
              </span>
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-gray-900 truncate">{user.anonymizedId}</p>
              <p className="text-xs text-gray-500">
                {user.memoryCount} facts · {user.patternCount} patterns · {user.pendingTriggers} triggers
              </p>
            </div>
            <div className="text-right">
              <p className="text-xs text-gray-400">{formatTimeAgo(user.lastActive)}</p>
              <span className={`inline-block mt-1 text-xs px-1.5 py-0.5 rounded ${
                user.riskLevel === 'low' ? 'bg-green-100 text-green-600' :
                user.riskLevel === 'medium' ? 'bg-yellow-100 text-yellow-600' :
                'bg-red-100 text-red-600'
              }`}>
                {user.riskLevel}
              </span>
            </div>
            <ChevronRight className="w-4 h-4 text-gray-400" />
          </button>
        ))}
        {users.length === 0 && (
          <div className="p-8 text-center text-gray-400 text-sm">
            No users with memory data yet. Start chatting to generate insights!
          </div>
        )}
      </div>
    </div>
  );
}

// ── Memory Card ──
function MemoryCard({ category, facts }) {
  const Icon = CATEGORY_ICONS[category] || Zap;
  const colorClass = CATEGORY_COLORS[category] || 'bg-gray-100 text-gray-700';

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-4">
      <div className="flex items-center gap-2 mb-3">
        <div className={`p-1.5 rounded-lg ${colorClass}`}>
          <Icon className="w-4 h-4" />
        </div>
        <h4 className="text-sm font-semibold text-gray-700 capitalize">
          {category.replace(/_/g, ' ')}
        </h4>
        <span className="ml-auto text-xs text-gray-400">{facts.length} fact{facts.length !== 1 ? 's' : ''}</span>
      </div>
      <div className="space-y-2">
        {facts.map((fact, i) => (
          <div key={i} className="flex items-start gap-2">
            <div className="w-1.5 h-1.5 rounded-full bg-purple-400 mt-1.5 shrink-0" />
            <div className="flex-1">
              <span className="text-xs font-medium text-gray-600">{fact.key}: </span>
              <span className="text-sm text-gray-900">{fact.value}</span>
              <div className="flex items-center gap-2 mt-0.5">
                <div className="h-1 w-16 bg-gray-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-purple-400 rounded-full"
                    style={{ width: `${(fact.confidence || 0.8) * 100}%` }}
                  />
                </div>
                <span className="text-[10px] text-gray-400">
                  {Math.round((fact.confidence || 0.8) * 100)}%
                </span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Pattern Card ──
function PatternCard({ pattern }) {
  const Icon = PATTERN_ICONS[pattern.type] || Clock;

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-4">
      <div className="flex items-center gap-3">
        <div className="p-2 bg-blue-50 rounded-lg">
          <Icon className="w-5 h-5 text-blue-600" />
        </div>
        <div className="flex-1">
          <p className="text-sm font-medium text-gray-900 capitalize">
            {pattern.type.replace(/_/g, ' ')}
          </p>
          <p className="text-xs text-gray-500">
            Usually around <strong>{formatHour(pattern.hour)}</strong>
            {pattern.minute > 0 && `:${pattern.minute.toString().padStart(2, '0')}`}
          </p>
        </div>
        <div className="text-right">
          <p className="text-lg font-bold text-gray-900">{pattern.samples}</p>
          <p className="text-[10px] text-gray-400">samples</p>
        </div>
      </div>
      <div className="mt-3 flex items-center gap-2">
        <div className="flex-1 h-1.5 bg-gray-100 rounded-full overflow-hidden">
          <div
            className="h-full bg-blue-500 rounded-full transition-all"
            style={{ width: `${(pattern.confidence || 0) * 100}%` }}
          />
        </div>
        <span className="text-xs text-gray-500">{Math.round((pattern.confidence || 0) * 100)}% confidence</span>
      </div>
      {pattern.days && pattern.days.length > 0 && (
        <div className="mt-2 flex gap-1">
          {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((day, i) => (
            <span
              key={i}
              className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-medium ${
                pattern.days.includes(i)
                  ? 'bg-blue-500 text-white'
                  : 'bg-gray-100 text-gray-400'
              }`}
            >
              {day}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Trigger Card ──
function TriggerCard({ trigger, onCancel }) {
  const statusColors = {
    pending: 'bg-amber-100 text-amber-700',
    sent: 'bg-green-100 text-green-700',
    cancelled: 'bg-gray-100 text-gray-500',
    failed: 'bg-red-100 text-red-700',
  };

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-4">
      <div className="flex items-start gap-3">
        <div className="p-2 bg-amber-50 rounded-lg">
          <Bell className="w-4 h-4 text-amber-600" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <span className="text-xs font-medium capitalize text-gray-600">
              {trigger.triggerType?.replace(/_/g, ' ')}
            </span>
            <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${statusColors[trigger.status] || ''}`}>
              {trigger.status}
            </span>
            {trigger.recurring && (
              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-purple-100 text-purple-700 font-medium">
                🔄 {trigger.recurrencePattern}
              </span>
            )}
          </div>
          <p className="text-sm text-gray-900 line-clamp-2">{trigger.message}</p>
          <p className="text-xs text-gray-400 mt-1">
            {trigger.status === 'pending'
              ? `Scheduled: ${new Date(trigger.triggerAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}`
              : trigger.sentAt
              ? `Sent: ${new Date(trigger.sentAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}`
              : `Created: ${new Date(trigger.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}`}
          </p>
          {trigger.context && (
            <p className="text-xs text-gray-400 mt-0.5 italic">Context: {trigger.context}</p>
          )}
        </div>
        {trigger.status === 'pending' && onCancel && (
          <button
            onClick={() => onCancel(trigger._id)}
            className="p-1.5 text-gray-400 hover:text-red-500 transition-colors"
            title="Cancel trigger"
          >
            <XCircle className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );
}

// ── Schedule Tab ──
function ScheduleTab({ schedule, onCancel }) {
  const { dailyRoutine = [], upcomingEvents = [], pendingTriggers = [] } = schedule || {};

  function toISTTime(dateStr) {
    if (!dateStr) return '—';
    return new Date(dateStr).toLocaleTimeString('en-IN', {
      hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata',
    });
  }

  function toISTDateTime(dateStr) {
    if (!dateStr) return '—';
    return new Date(dateStr).toLocaleString('en-IN', {
      day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata',
    });
  }

  const KEY_META = {
    wake_time:           { label: 'Wakes Up',              Icon: Sun,           color: 'bg-amber-50 text-amber-600 border-amber-200',  dot: 'bg-amber-400' },
    college_start_time:  { label: 'College Starts',        Icon: BookOpen,      color: 'bg-blue-50 text-blue-600 border-blue-200',     dot: 'bg-blue-400' },
    college_return_time: { label: 'Returns from College',  Icon: Home,          color: 'bg-green-50 text-green-600 border-green-200',  dot: 'bg-green-400' },
    sleep_time:          { label: 'Goes to Sleep',         Icon: Moon,          color: 'bg-indigo-50 text-indigo-600 border-indigo-200', dot: 'bg-indigo-400' },
    study_time:          { label: 'Study Time',            Icon: BookOpen,      color: 'bg-purple-50 text-purple-600 border-purple-200', dot: 'bg-purple-400' },
    next_exam_datetime:  { label: 'Exam',                  Icon: AlertTriangle, color: 'bg-red-50 text-red-600 border-red-200',        dot: 'bg-red-400' },
    exam_end_time:       { label: 'Exam Ends',             Icon: CheckCircle,   color: 'bg-teal-50 text-teal-600 border-teal-200',     dot: 'bg-teal-400' },
    friend_birthday:     { label: "Friend's Birthday",     Icon: Heart,         color: 'bg-pink-50 text-pink-600 border-pink-200',     dot: 'bg-pink-400' },
    birthday:            { label: 'Birthday',              Icon: Heart,         color: 'bg-rose-50 text-rose-600 border-rose-200',     dot: 'bg-rose-400' },
  };

  const RECURRENCE_LABELS = {
    daily: 'Every day', weekdays: 'Mon–Fri', weekends: 'Sat–Sun', weekly: 'Weekly', once: 'Once',
  };
  const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  function daysUntil(dateStr) {
    if (!dateStr) return null;
    return Math.ceil((new Date(dateStr) - Date.now()) / 86400000);
  }

  function triggerSourceMeta(label) {
    if (label === 'Rule Engine') return { cls: 'bg-indigo-100 text-indigo-700', IconC: Bot };
    if (label === 'Pattern')     return { cls: 'bg-blue-100 text-blue-700',     IconC: Zap };
    if (label === 'You (LLM)')   return { cls: 'bg-purple-100 text-purple-700', IconC: Sparkles };
    return { cls: 'bg-gray-100 text-gray-600', IconC: Bell };
  }

  return (
    <div className="space-y-6">

      {/* ─── Daily Routine (recurring time-aware facts) */}
      <div>
        <h3 className="text-sm font-semibold text-gray-700 mb-3 flex items-center gap-2">
          <CalendarClock className="w-4 h-4" /> Daily Routine
          <span className="ml-auto text-xs text-gray-400 font-normal">Learned from chat · updates automatically</span>
        </h3>
        {dailyRoutine.length > 0 ? (
          <div className="relative pl-7">
            {/* vertical timeline line */}
            <div className="absolute left-3 top-4 bottom-4 w-0.5 bg-gray-200" />
            <div className="space-y-1">
              {dailyRoutine.map((item) => {
                const meta = KEY_META[item.key] || {
                  label: item.key.replace(/_/g, ' '), Icon: Clock,
                  color: 'bg-gray-50 text-gray-600 border-gray-200', dot: 'bg-gray-400',
                };
                const { Icon } = meta;
                return (
                  <div key={item._id || item.key} className="relative flex items-start gap-3 py-2">
                    {/* timeline dot */}
                    <div className={`absolute -left-4 w-2.5 h-2.5 rounded-full mt-2 ring-2 ring-white ${meta.dot}`} />
                    <div className={`flex-shrink-0 p-1.5 rounded-lg border ${meta.color}`}>
                      <Icon className="w-3.5 h-3.5" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-medium text-gray-900">{meta.label}</span>
                        <span className="font-mono text-sm font-bold text-gray-800">{toISTTime(item.timeValue)}</span>
                        <span className="text-xs text-gray-400 italic truncate">“{item.value}”</span>
                      </div>
                      <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                        {item.recurrenceType && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-gray-100 text-gray-600 font-medium">
                            🔄 {RECURRENCE_LABELS[item.recurrenceType] || item.recurrenceType}
                          </span>
                        )}
                        {item.dayOfWeek?.length > 0 && (
                          <div className="flex gap-0.5">
                            {DAY_NAMES.map((d, i) => (
                              <span key={i} className={`w-5 h-5 text-[9px] font-semibold rounded flex items-center justify-center ${
                                item.dayOfWeek.includes(i) ? 'bg-indigo-500 text-white' : 'bg-gray-100 text-gray-300'
                              }`}>{d[0]}</span>
                            ))}
                          </div>
                        )}
                        <span className="text-[10px] text-gray-400">
                          {Math.round((item.confidence || 0.8) * 100)}% confidence
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="bg-gray-50 rounded-xl p-6 text-center">
            <CalendarClock className="w-7 h-7 mx-auto mb-2 text-gray-300" />
            <p className="text-sm text-gray-400">No daily routine learned yet.</p>
            <p className="text-xs text-gray-400 mt-1">When the user mentions times — “I wake at 8am”, “college at 9”, “so raha hu” — schedule will appear here.</p>
          </div>
        )}
      </div>

      {/* ─── Upcoming One-time Events */}
      {upcomingEvents.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold text-gray-700 mb-3 flex items-center gap-2">
            <CalendarDays className="w-4 h-4" /> Upcoming Events
          </h3>
          <div className="space-y-2">
            {upcomingEvents.map((item) => {
              const meta = KEY_META[item.key] || {
                label: item.key.replace(/_/g, ' '), Icon: Calendar,
                color: 'bg-gray-50 text-gray-600 border-gray-200',
              };
              const { Icon } = meta;
              const d = daysUntil(item.timeValue);
              return (
                <div key={item._id || item.key} className="bg-white rounded-xl border border-gray-200 p-3 flex items-center gap-3">
                  <div className={`p-2 rounded-lg border ${meta.color} shrink-0`}>
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-gray-900">
                      {meta.label}: <span className="text-gray-700">{item.value}</span>
                    </p>
                    <p className="text-xs text-gray-500 mt-0.5">{toISTDateTime(item.timeValue)}</p>
                  </div>
                  {d !== null && (
                    <span className={`text-xs font-bold px-2 py-1 rounded-full shrink-0 ${
                      d <= 0 ? 'bg-gray-100 text-gray-400' :
                      d <= 1 ? 'bg-red-100 text-red-600' :
                      d <= 3 ? 'bg-amber-100 text-amber-700' :
                      'bg-green-100 text-green-700'
                    }`}>
                      {d <= 0 ? 'Today/Past' : `${d}d away`}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ─── Bot's Scheduled Messages */}
      <div>
        <h3 className="text-sm font-semibold text-gray-700 mb-3 flex items-center gap-2">
          <Bot className="w-4 h-4" /> Bot’s Scheduled Messages
          {pendingTriggers.length > 0 && (
            <span className="ml-auto text-xs bg-amber-100 text-amber-700 px-2 py-0.5 rounded-full font-medium">
              {pendingTriggers.length} pending
            </span>
          )}
        </h3>
        {pendingTriggers.length > 0 ? (
          <div className="space-y-2">
            {pendingTriggers.map((trigger) => {
              const { cls, IconC } = triggerSourceMeta(trigger.sourceLabel);
              return (
                <div key={trigger._id} className="bg-white rounded-xl border border-gray-200 p-3">
                  <div className="flex items-start gap-3">
                    <div className="p-1.5 bg-amber-50 rounded-lg shrink-0 mt-0.5">
                      <Bell className="w-3.5 h-3.5 text-amber-600" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap mb-1">
                        <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium inline-flex items-center gap-1 ${cls}`}>
                          <IconC className="w-2.5 h-2.5" />
                          {trigger.sourceLabel}
                        </span>
                        <span className="text-xs font-medium text-gray-600 capitalize">
                          {trigger.triggerType?.replace(/_/g, ' ')}
                        </span>
                      </div>
                      <p className="text-sm text-gray-900">{trigger.message}</p>
                      <p className="text-xs text-gray-400 mt-1">
                        📅 {toISTDateTime(trigger.triggerAt)}
                      </p>
                      {trigger.context && (
                        <p className="text-xs text-gray-400 mt-0.5 italic">{trigger.context}</p>
                      )}
                    </div>
                    <button
                      onClick={() => onCancel && onCancel(trigger._id)}
                      className="p-1.5 text-gray-300 hover:text-red-500 transition-colors shrink-0"
                      title="Cancel trigger"
                    >
                      <XCircle className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="bg-gray-50 rounded-xl p-4 text-center text-gray-400 text-sm">
            No pending bot messages. Schedule is clear! 🧘
          </div>
        )}
      </div>
    </div>
  );
}

// ── Dashboard Tab ──
function DashboardTab({ user }) {
  const {
    careerGoals = [],
    researchPapers = [],
    productivityScore = 5,
    dashboardNotes = '',
    examSchedule = [],
  } = user;

  const productivityColor =
    productivityScore >= 7 ? 'text-green-700 bg-green-50 border-green-200' :
    productivityScore >= 4 ? 'text-yellow-700 bg-yellow-50 border-yellow-200' :
    'text-red-700 bg-red-50 border-red-200';

  const productivityBar =
    productivityScore >= 7 ? 'bg-green-500' :
    productivityScore >= 4 ? 'bg-yellow-500' :
    'bg-red-500';

  const goalStatusColor = {
    planned: 'bg-gray-100 text-gray-600',
    in_progress: 'bg-blue-100 text-blue-700',
    completed: 'bg-green-100 text-green-700',
    dropped: 'bg-red-100 text-red-400',
  };

  const paperStatusColor = {
    idea: 'bg-purple-100 text-purple-600',
    literature_review: 'bg-blue-100 text-blue-600',
    writing: 'bg-amber-100 text-amber-700',
    submitted: 'bg-orange-100 text-orange-700',
    published: 'bg-green-100 text-green-700',
    dropped: 'bg-red-100 text-red-400',
  };

  const goalCategoryIcon = {
    placement: Briefcase,
    higher_education: GraduationCap,
    skill: Code2,
    internship: Building2,
    project: Layers,
    research: FlaskConical,
    other: Target,
  };

  const examPrepColor = {
    not_started: 'bg-gray-100 text-gray-500',
    in_progress: 'bg-blue-100 text-blue-700',
    revision: 'bg-amber-100 text-amber-700',
    done: 'bg-green-100 text-green-700',
  };

  function daysLeft(date) {
    if (!date) return null;
    const diff = new Date(date) - new Date();
    return Math.ceil(diff / 86400000);
  }

  return (
    <div className="space-y-6">
      {/* Productivity Score */}
      <div className={`rounded-xl border p-4 ${productivityColor}`}>
        <div className="flex items-center gap-3 mb-3">
          <Gauge className="w-5 h-5" />
          <h3 className="text-sm font-semibold">Productivity Score</h3>
          <span className="ml-auto text-2xl font-bold">
            {productivityScore}<span className="text-sm font-normal">/10</span>
          </span>
        </div>
        <div className="w-full h-2.5 bg-white/60 rounded-full overflow-hidden">
          <div
            className={`h-full rounded-full transition-all ${productivityBar}`}
            style={{ width: `${productivityScore * 10}%` }}
          />
        </div>
      </div>

      {/* Exam Schedule */}
      {examSchedule.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold text-gray-700 mb-3 flex items-center gap-2">
            <Calendar className="w-4 h-4" /> Exam Schedule
          </h3>
          <div className="space-y-2">
            {examSchedule.map((exam, i) => {
              const days = daysLeft(exam.date);
              return (
                <div key={i} className="bg-white rounded-xl border border-gray-200 p-3 flex items-center gap-3">
                  <div className="flex-1">
                    <p className="text-sm font-medium text-gray-900">{exam.subject}</p>
                    {exam.date && (
                      <p className="text-xs text-gray-400">
                        {new Date(exam.date).toLocaleDateString('en-IN')}
                        {days !== null && (
                          <span className={`ml-1 font-medium ${
                            days <= 0 ? 'text-gray-400' :
                            days <= 3 ? 'text-red-500' :
                            days <= 7 ? 'text-amber-500' : 'text-green-500'
                          }`}>
                            {days <= 0 ? '(over)' : `· ${days}d left`}
                          </span>
                        )}
                      </p>
                    )}
                  </div>
                  <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${
                    examPrepColor[exam.prepStatus || 'not_started']
                  }`}>
                    {(exam.prepStatus || 'not_started').replace(/_/g, ' ')}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Career Goals */}
      <div>
        <h3 className="text-sm font-semibold text-gray-700 mb-3 flex items-center gap-2">
          <Briefcase className="w-4 h-4" /> Career Goals
        </h3>
        {careerGoals.length > 0 ? (
          <div className="space-y-2">
            {careerGoals.map((goal, i) => {
              const Icon = goalCategoryIcon[goal.category] || Target;
              const days = daysLeft(goal.deadline);
              return (
                <div key={i} className="bg-white rounded-xl border border-gray-200 p-3">
                  <div className="flex items-start gap-2">
                    <div className="p-1.5 bg-indigo-50 rounded-lg shrink-0">
                      <Icon className="w-3.5 h-3.5 text-indigo-600" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-gray-900">{goal.goal}</p>
                      <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                        <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-indigo-50 text-indigo-600 font-medium capitalize">
                          {goal.category?.replace(/_/g, ' ')}
                        </span>
                        <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${
                          goalStatusColor[goal.status] || 'bg-gray-100 text-gray-500'
                        }`}>
                          {goal.status?.replace(/_/g, ' ')}
                        </span>
                        {goal.deadline && days !== null && (
                          <span className={`text-[10px] font-medium ${
                            days <= 0 ? 'text-gray-400' :
                            days <= 7 ? 'text-red-500' :
                            days <= 30 ? 'text-amber-500' : 'text-green-500'
                          }`}>
                            {days <= 0 ? 'deadline passed' : `${days}d left`}
                          </span>
                        )}
                      </div>
                      {goal.notes && (
                        <p className="text-xs text-gray-400 mt-1 italic">{goal.notes}</p>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="bg-gray-50 rounded-xl p-4 text-center text-gray-400 text-sm">
            No career goals tracked yet.
          </div>
        )}
      </div>

      {/* Research Papers */}
      <div>
        <h3 className="text-sm font-semibold text-gray-700 mb-3 flex items-center gap-2">
          <FlaskConical className="w-4 h-4" /> Research Papers
        </h3>
        {researchPapers.length > 0 ? (
          <div className="space-y-2">
            {researchPapers.map((paper, i) => {
              const days = daysLeft(paper.deadline);
              return (
                <div key={i} className="bg-white rounded-xl border border-gray-200 p-3">
                  <div className="flex items-start gap-2">
                    <div className="p-1.5 bg-purple-50 rounded-lg shrink-0">
                      <FileText className="w-3.5 h-3.5 text-purple-600" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-gray-900">{paper.title}</p>
                      <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                        <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${
                          paperStatusColor[paper.status] || 'bg-gray-100 text-gray-500'
                        }`}>
                          {paper.status?.replace(/_/g, ' ')}
                        </span>
                        {paper.deadline && days !== null && (
                          <span className={`text-[10px] font-medium ${
                            days <= 0 ? 'text-gray-400' :
                            days <= 7 ? 'text-red-500' :
                            days <= 30 ? 'text-amber-500' : 'text-green-500'
                          }`}>
                            {days <= 0 ? 'deadline passed' : `${days}d left`}
                          </span>
                        )}
                      </div>
                      {paper.notes && (
                        <p className="text-xs text-gray-400 mt-1 italic">{paper.notes}</p>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="bg-gray-50 rounded-xl p-4 text-center text-gray-400 text-sm">
            No research papers tracked yet.
          </div>
        )}
      </div>

      {/* Dashboard Notes */}
      {dashboardNotes && (
        <div>
          <h3 className="text-sm font-semibold text-gray-700 mb-3 flex items-center gap-2">
            <StickyNote className="w-4 h-4" /> Dashboard Notes
          </h3>
          <div className="bg-yellow-50 border border-yellow-200 rounded-xl p-4">
            <p className="text-sm text-gray-700 whitespace-pre-wrap">{dashboardNotes}</p>
          </div>
        </div>
      )}
    </div>
  );
}

// ── User Detail View ──
function UserDetailView({ userId, onBack, onDeleted }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [schedule, setSchedule] = useState(null);
  const [activeTab, setActiveTab] = useState('memories');
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [insightsResp, scheduleResp] = await Promise.all([
        insightsAPI.getUserInsights(userId),
        insightsAPI.getUserSchedule(userId).catch(() => ({ data: null })),
      ]);
      setData(insightsResp.data);
      setSchedule(scheduleResp.data);
    } catch (err) {
      console.error('Failed to load user insights:', err);
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleCancelTrigger = async (triggerId) => {
    try {
      await insightsAPI.cancelTrigger(triggerId);
      fetchData();
    } catch (err) {
      console.error('Cancel failed:', err);
    }
  };

  const handleDeleteUser = async () => {
    setDeleting(true);
    try {
      await insightsAPI.deleteUser(userId);
      onDeleted?.();
      onBack();
    } catch (err) {
      console.error('Delete failed:', err);
      setDeleting(false);
      setShowDeleteConfirm(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-purple-600" />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="text-center py-10 text-gray-500">
        <p>Failed to load user data.</p>
        <button onClick={onBack} className="mt-2 text-purple-600 hover:underline">Go back</button>
      </div>
    );
  }

  const { user, memories, upcomingTriggers, triggerHistory } = data;
  const categories = memories?.categories || {};
  const patterns = memories?.patterns || [];

  // Build radar chart data for patterns
  const radarData = patterns.map(p => ({
    type: p.type.replace(/_/g, ' '),
    confidence: Math.round(p.confidence * 100),
    samples: p.samples,
  }));

  return (
    <div>
      {/* Delete Confirmation Modal */}
      {showDeleteConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="bg-white rounded-2xl shadow-xl p-6 w-full max-w-sm mx-4">
            <div className="flex items-center gap-3 mb-4">
              <div className="p-2 bg-red-100 rounded-xl">
                <Trash2 className="w-5 h-5 text-red-600" />
              </div>
              <h3 className="text-base font-bold text-gray-900">Delete User?</h3>
            </div>
            <p className="text-sm text-gray-600 mb-1">
              This will permanently delete <strong>{data?.user?.anonymizedId}</strong> and ALL their data:
            </p>
            <ul className="text-xs text-gray-500 list-disc list-inside mb-4 space-y-0.5">
              <li>All messages &amp; conversation history</li>
              <li>Memories &amp; learned facts</li>
              <li>Time patterns &amp; triggers</li>
              <li>Mood history &amp; crisis alerts</li>
              <li>Career goals, exams, dashboard</li>
            </ul>
            <p className="text-xs text-red-500 font-medium mb-5">This action cannot be undone.</p>
            <div className="flex gap-3">
              <button
                onClick={() => setShowDeleteConfirm(false)}
                disabled={deleting}
                className="flex-1 py-2 px-4 rounded-xl border border-gray-200 text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                onClick={handleDeleteUser}
                disabled={deleting}
                className="flex-1 py-2 px-4 rounded-xl bg-red-600 text-white text-sm font-medium hover:bg-red-700 transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {deleting ? (
                  <div className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                ) : (
                  <Trash2 className="w-4 h-4" />
                )}
                {deleting ? 'Deleting...' : 'Delete Forever'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="flex items-center gap-4 mb-6">
        <button onClick={onBack} className="p-2 hover:bg-gray-100 rounded-lg transition-colors">
          <ArrowLeft className="w-5 h-5 text-gray-600" />
        </button>
        <div className="w-12 h-12 bg-gradient-to-br from-purple-400 to-indigo-500 rounded-full flex items-center justify-center">
          <span className="text-lg font-bold text-white">
            {user.anonymizedId?.substring(0, 2).toUpperCase()}
          </span>
        </div>
        <div>
          <h2 className="text-lg font-bold text-gray-900">{user.anonymizedId}</h2>
          <p className="text-sm text-gray-500">
            Sem {user.semester} · {user.riskLevel} risk · {user.trendLabel} · Last active {formatTimeAgo(user.lastActive)}
          </p>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <button onClick={fetchData} className="p-2 hover:bg-gray-100 rounded-lg">
            <RefreshCw className="w-4 h-4 text-gray-500" />
          </button>
          <button
            onClick={() => setShowDeleteConfirm(true)}
            className="p-2 hover:bg-red-50 rounded-lg text-gray-400 hover:text-red-500 transition-colors"
            title="Delete user"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Quick Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
        <div className="bg-purple-50 rounded-xl p-4 text-center">
          <p className="text-2xl font-bold text-purple-700">{memories?.totalFacts || 0}</p>
          <p className="text-xs text-purple-500">Remembered Facts</p>
        </div>
        <div className="bg-blue-50 rounded-xl p-4 text-center">
          <p className="text-2xl font-bold text-blue-700">{patterns.length}</p>
          <p className="text-xs text-blue-500">Time Patterns</p>
        </div>
        <div className="bg-amber-50 rounded-xl p-4 text-center">
          <p className="text-2xl font-bold text-amber-700">{upcomingTriggers?.length || 0}</p>
          <p className="text-xs text-amber-500">Pending Triggers</p>
        </div>
        <div className={`rounded-xl p-4 text-center ${
          (user.productivityScore || 5) >= 7 ? 'bg-green-50' :
          (user.productivityScore || 5) >= 4 ? 'bg-yellow-50' : 'bg-red-50'
        }`}>
          <p className={`text-2xl font-bold ${
            (user.productivityScore || 5) >= 7 ? 'text-green-700' :
            (user.productivityScore || 5) >= 4 ? 'text-yellow-700' : 'text-red-700'
          }`}>{user.productivityScore ?? 5}<span className="text-sm font-normal">/10</span></p>
          <p className={`text-xs ${
            (user.productivityScore || 5) >= 7 ? 'text-green-500' :
            (user.productivityScore || 5) >= 4 ? 'text-yellow-500' : 'text-red-500'
          }`}>Productivity</p>
        </div>
      </div>

      {/* Tab Bar */}
      <div className="flex gap-1 p-1 bg-gray-100 rounded-xl mb-6">
        {[
          { id: 'memories',  label: 'Memories',   icon: Brain },
          { id: 'rules',     label: 'Rules',      icon: ScrollText },
          { id: 'schedule',  label: 'Schedule',   icon: CalendarClock },
          { id: 'dashboard', label: 'Dashboard',  icon: Gauge },
          { id: 'triggers',  label: 'Patterns',   icon: Bell },
        ].map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => setActiveTab(id)}
            className={`flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-sm font-medium transition-all ${
              activeTab === id
                ? 'bg-white text-gray-900 shadow-sm'
                : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{label}</span>
          </button>
        ))}
      </div>

      {/* Tab: Memories */}
      {activeTab === 'memories' && (
        <div>
          {Object.keys(categories).length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {Object.entries(categories).map(([category, facts]) => (
                <MemoryCard key={category} category={category} facts={facts} />
              ))}
            </div>
          ) : (
            <div className="bg-gray-50 rounded-xl p-8 text-center text-gray-400 text-sm">
              No memories extracted yet. Chat more to build the memory profile!
            </div>
          )}
        </div>
      )}

      {/* Tab: Rules */}
      {activeTab === 'rules' && (
        <RulesTab userId={userId} />
      )}

      {/* Tab: Schedule */}
      {activeTab === 'schedule' && (
        <ScheduleTab schedule={schedule} onCancel={handleCancelTrigger} />
      )}

      {/* Tab: Dashboard */}
      {activeTab === 'dashboard' && (
        <DashboardTab user={user} />
      )}

      {/* Tab: Patterns & Triggers */}
      {activeTab === 'triggers' && (
        <div className="space-y-6">
          {/* Patterns Section */}
          <div>
            <h3 className="text-sm font-semibold text-gray-700 mb-3 flex items-center gap-2">
              <Clock className="w-4 h-4" /> Time Patterns
            </h3>
            {patterns.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="md:col-span-2">
                  {radarData.length >= 3 && (
                    <div className="bg-white rounded-xl border border-gray-200 p-4 mb-3">
                      <ResponsiveContainer width="100%" height={250}>
                        <RadarChart data={radarData}>
                          <PolarGrid />
                          <PolarAngleAxis dataKey="type" tick={{ fontSize: 11 }} />
                          <PolarRadiusAxis angle={30} domain={[0, 100]} />
                          <Radar name="Confidence" dataKey="confidence" stroke="#3b82f6" fill="#3b82f6" fillOpacity={0.3} />
                        </RadarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>
                {patterns.map((pattern, i) => (
                  <PatternCard key={i} pattern={pattern} />
                ))}
              </div>
            ) : (
              <div className="bg-gray-50 rounded-xl p-6 text-center text-gray-400 text-sm">
                No time patterns detected yet. More conversation data needed.
              </div>
            )}
          </div>

          {/* Upcoming Triggers */}
          <div>
            <h3 className="text-sm font-semibold text-gray-700 mb-3 flex items-center gap-2">
              <Bell className="w-4 h-4" /> Upcoming Triggers
            </h3>
            {upcomingTriggers && upcomingTriggers.length > 0 ? (
              <div className="space-y-2">
                {upcomingTriggers.map((trigger) => (
                  <TriggerCard key={trigger._id} trigger={trigger} onCancel={handleCancelTrigger} />
                ))}
              </div>
            ) : (
              <div className="bg-gray-50 rounded-xl p-4 text-center text-gray-400 text-sm">
                No pending triggers.
              </div>
            )}
          </div>

          {/* Trigger History */}
          <div>
            <h3 className="text-sm font-semibold text-gray-700 mb-3 flex items-center gap-2">
              <BarChart3 className="w-4 h-4" /> Trigger History
            </h3>
            {triggerHistory && triggerHistory.length > 0 ? (
              <div className="space-y-2">
                {triggerHistory.slice(0, 10).map((trigger) => (
                  <TriggerCard key={trigger._id} trigger={trigger} />
                ))}
              </div>
            ) : (
              <div className="bg-gray-50 rounded-xl p-4 text-center text-gray-400 text-sm">
                No trigger history yet.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Main Page ──
export default function UserInsightsPage() {
  const [view, setView] = useState('overview'); // 'overview' | 'detail'
  const [selectedUserId, setSelectedUserId] = useState(null);
  const [users, setUsers] = useState([]);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);

  const fetchOverview = useCallback(async () => {
    setLoading(true);
    try {
      const [usersResp, statsResp] = await Promise.all([
        insightsAPI.getUsers(),
        insightsAPI.getStats(),
      ]);
      setUsers(usersResp.data.users || []);
      setStats(statsResp.data || null);
    } catch (err) {
      console.error('Failed to fetch insights overview:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchOverview();
  }, [fetchOverview]);

  const handleSelectUser = (userId) => {
    setSelectedUserId(userId);
    setView('detail');
  };

  const handleBack = () => {
    setView('overview');
    setSelectedUserId(null);
    fetchOverview();
  };

  if (loading && view === 'overview') {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-purple-600" />
      </div>
    );
  }

  if (view === 'detail' && selectedUserId) {
    return (
      <div className="p-6">
        <UserDetailView userId={selectedUserId} onBack={handleBack} onDeleted={fetchOverview} />
      </div>
    );
  }

  return (
    <div className="p-6">
      {/* Page Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
            <Brain className="w-6 h-6 text-purple-600" />
            User Insights
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            Memory system, learned patterns, and proactive triggers
          </p>
        </div>
        <button onClick={fetchOverview} className="p-2 hover:bg-gray-100 rounded-lg transition-colors">
          <RefreshCw className="w-5 h-5 text-gray-500" />
        </button>
      </div>

      {/* Stats */}
      <StatsOverview stats={stats} />

      {/* Charts + User List */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <CategoryChart data={stats?.categoryDistribution} />
            <PatternChart data={stats?.patternDistribution} />
          </div>
        </div>
        <div>
          <UserList users={users} onSelect={handleSelectUser} />
        </div>
      </div>
    </div>
  );
}
