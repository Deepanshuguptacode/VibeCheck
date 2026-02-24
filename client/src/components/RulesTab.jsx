import { useState, useEffect, useCallback } from 'react';
import { ruleEngineAPI } from '../services/api';
import {
  Sparkles,
  Plus,
  Edit3,
  Trash2,
  ToggleLeft,
  ToggleRight,
  ChevronDown,
  ChevronUp,
  Zap,
  Clock,
  Brain,
  Bot,
  Shield,
  RefreshCw,
  Save,
  X,
  AlertTriangle,
  CheckCircle,
} from 'lucide-react';

const CATEGORY_COLORS = {
  routine: 'bg-blue-100 text-blue-700',
  academic: 'bg-purple-100 text-purple-700',
  social: 'bg-pink-100 text-pink-700',
  festival: 'bg-amber-100 text-amber-700',
  wellness: 'bg-green-100 text-green-700',
  interest: 'bg-indigo-100 text-indigo-700',
  custom: 'bg-gray-100 text-gray-700',
};

const SOURCE_BADGES = {
  llm_generated: { label: 'AI Generated', color: 'bg-violet-100 text-violet-700', icon: Sparkles },
  llm_modified: { label: 'AI Modified', color: 'bg-violet-50 text-violet-600', icon: Sparkles },
  admin_created: { label: 'Manual', color: 'bg-blue-100 text-blue-700', icon: Edit3 },
  admin_modified: { label: 'Edited', color: 'bg-blue-50 text-blue-600', icon: Edit3 },
  global: { label: 'Global', color: 'bg-gray-100 text-gray-600', icon: Shield },
};

const CONDITION_TYPES = [
  { value: 'memory_exists', label: 'Memory Exists' },
  { value: 'memory_value', label: 'Memory Value' },
  { value: 'time_match', label: 'Time Match' },
  { value: 'day_match', label: 'Day Match' },
  { value: 'day_exclude', label: 'Day Exclude' },
  { value: 'memory_time_match', label: 'Memory Time Match' },
  { value: 'no_recent_message', label: 'No Recent Message' },
  { value: 'date_match', label: 'Date Match' },
  { value: 'days_until', label: 'Days Until' },
  { value: 'search_events', label: 'Search Events' },
];

const CATEGORIES = ['routine', 'academic', 'social', 'festival', 'wellness', 'interest', 'custom'];
const TRIGGER_TYPES = ['custom', 'sleep_checkin', 'wake_up', 'study_reminder', 'mood_checkin', 'break_reminder', 'exam_prep', 'rule_engine'];
const RECURRENCE_OPTIONS = [
  { value: '', label: 'None' },
  { value: 'daily', label: 'Daily' },
  { value: 'weekdays', label: 'Weekdays' },
  { value: 'weekends', label: 'Weekends' },
  { value: 'weekly', label: 'Weekly' },
];

// ── Condition description helper ──
function describeCondition(c) {
  const p = c.params || {};
  switch (c.type) {
    case 'memory_exists': return `Memory [${p.category}:${p.key}] exists`;
    case 'memory_value': return `[${p.category}:${p.key}] ${p.operator} "${p.value}"`;
    case 'time_match': return `Time ${p.hour_min}:00 – ${p.hour_max}:00 IST`;
    case 'day_match': {
      const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      return `Days: ${(p.days || []).map(d => days[d]).join(', ')}`;
    }
    case 'day_exclude': {
      const days2 = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      return `Exclude: ${(p.days || []).map(d => days2[d]).join(', ')}`;
    }
    case 'memory_time_match': return `Near [${p.category}:${p.key}] ± ${p.window_minutes}min`;
    case 'no_recent_message': return `No bot msg in ${p.hours}h`;
    case 'date_match': return `Date matches [${p.key_category}:${p.key_name}]`;
    case 'days_until': return `${p.min}–${p.max} days until [${p.key_category}:${p.key_name}]`;
    case 'search_events': return `Google: "${(p.query_template || '').substring(0, 40)}…"`;
    default: return c.type;
  }
}

// ── RuleCard — shows a single rule with expand/collapse ──
function RuleCard({ rule, isGlobal, isNew, onToggle, onEdit, onDelete, defaultExpanded }) {
  const [expanded, setExpanded] = useState(!!defaultExpanded);
  const source = isGlobal ? 'global' : (rule.source || 'llm_generated');
  const badge = SOURCE_BADGES[source] || SOURCE_BADGES.global;
  const BadgeIcon = badge.icon;
  const catColor = CATEGORY_COLORS[rule.category] || CATEGORY_COLORS.custom;

  return (
    <div className={`rounded-xl border transition-all ${
      isNew ? 'border-violet-300 ring-2 ring-violet-100' :
      rule.enabled !== false ? 'border-gray-200 bg-white' : 'border-gray-100 bg-gray-50 opacity-60'
    } ${isNew ? 'bg-white' : ''}`}>
      {/* Header row */}
      <div className="flex items-center gap-2 px-4 py-3">
        {/* Clickable title area */}
        <div
          className="flex-1 min-w-0 cursor-pointer"
          onClick={() => setExpanded(!expanded)}
        >
          <div className="flex items-center gap-2 flex-wrap">
            {isNew && (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-violet-500 text-white animate-pulse">
                NEW
              </span>
            )}
            <h4 className="text-sm font-semibold text-gray-900 truncate">{rule.name || rule.id || rule.ruleId}</h4>
            <span className={`inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded-full ${catColor}`}>
              {rule.category}
            </span>
            <span className={`inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded-full ${badge.color}`}>
              <BadgeIcon className="w-2.5 h-2.5" />{badge.label}
            </span>
          </div>
          <p className="text-xs text-gray-500 mt-0.5 truncate">{rule.description}</p>
        </div>

        {/* Right-side action buttons — always visible */}
        <div className="flex items-center gap-1 flex-shrink-0">
          <span className="text-xs text-gray-400 font-mono mr-1">P{rule.priority}</span>

          {!isGlobal && onToggle && (
            <button
              onClick={e => { e.stopPropagation(); onToggle(rule); }}
              className="p-1.5 hover:bg-gray-100 rounded-lg transition-colors"
              title={rule.enabled ? 'Disable rule' : 'Enable rule'}
            >
              {rule.enabled !== false ? (
                <ToggleRight className="w-4 h-4 text-green-500" />
              ) : (
                <ToggleLeft className="w-4 h-4 text-gray-400" />
              )}
            </button>
          )}

          {!isGlobal && onEdit && (
            <button
              onClick={e => { e.stopPropagation(); onEdit(rule); }}
              className="p-1.5 hover:bg-blue-50 rounded-lg transition-colors text-gray-400 hover:text-blue-600"
              title="Edit rule"
            >
              <Edit3 className="w-3.5 h-3.5" />
            </button>
          )}

          {!isGlobal && onDelete && (
            <button
              onClick={e => { e.stopPropagation(); onDelete(rule); }}
              className="p-1.5 hover:bg-red-50 rounded-lg transition-colors text-gray-400 hover:text-red-500"
              title="Delete rule"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            onClick={() => setExpanded(!expanded)}
            className="p-1.5 hover:bg-gray-100 rounded-lg transition-colors text-gray-400"
          >
            {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Expanded Details */}
      {expanded && (
        <div className="px-4 pb-4 border-t border-gray-100 pt-3 space-y-3">
          {/* Conditions */}
          <div>
            <p className="text-xs font-semibold text-gray-600 mb-1.5">Conditions (ALL must be true):</p>
            <div className="flex flex-wrap gap-1.5">
              {(rule.conditions || []).map((c, i) => (
                <span key={i} className="inline-flex items-center gap-1 text-xs bg-gray-100 text-gray-700 px-2 py-1 rounded-lg">
                  <Zap className="w-3 h-3 text-amber-500" />
                  {describeCondition(c)}
                </span>
              ))}
            </div>
          </div>

          {/* Message */}
          <div>
            <p className="text-xs font-semibold text-gray-600 mb-1">Message Template:</p>
            <div className="bg-purple-50 rounded-lg p-2.5 text-sm text-purple-800 font-medium leading-relaxed">
              {rule.message_template || rule.fallback_message || '(no message)'}
            </div>
            {rule.fallback_message && rule.message_template && (
              <p className="text-[11px] text-gray-400 mt-1">Fallback: {rule.fallback_message}</p>
            )}
          </div>

          {/* Meta */}
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-gray-500 bg-gray-50 rounded-lg px-3 py-2">
            <span>⏱ Cooldown: <strong>{rule.cooldown_hours}h</strong></span>
            <span>🎯 Threshold: <strong>{(rule.relevance_threshold || 0.7).toFixed(2)}</strong></span>
            <span>⚡ Trigger: <strong>{rule.trigger_type || 'custom'}</strong></span>
            {rule.recurrence && <span>🔁 Recurrence: <strong>{rule.recurrence}</strong></span>}
          </div>

          {/* LLM Reasoning */}
          {rule.llmReasoning && (
            <div className="bg-violet-50 border border-violet-100 rounded-lg p-2.5 text-xs text-violet-700 flex gap-2">
              <Sparkles className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />
              <span><span className="font-semibold">AI Reasoning:</span> {rule.llmReasoning}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ── RuleEditor Modal ──
function RuleEditor({ rule, onSave, onClose }) {
  const isNew = !rule;
  const [form, setForm] = useState({
    ruleId: rule?.ruleId || `user_custom_${Date.now()}`,
    name: rule?.name || '',
    description: rule?.description || '',
    priority: rule?.priority || 50,
    category: rule?.category || 'custom',
    enabled: rule?.enabled !== false,
    conditions: rule?.conditions || [{ type: 'time_match', params: { hour_min: 9, hour_max: 11 } }],
    cooldown_hours: rule?.cooldown_hours || 22,
    relevance_threshold: rule?.relevance_threshold || 0.70,
    message_template: rule?.message_template || '',
    fallback_message: rule?.fallback_message || '',
    trigger_type: rule?.trigger_type || 'custom',
    recurrence: rule?.recurrence || '',
  });
  const [saving, setSaving] = useState(false);

  const updateField = (key, value) => setForm(prev => ({ ...prev, [key]: value }));

  const updateCondition = (idx, field, value) => {
    const newConditions = [...form.conditions];
    if (field === 'type') {
      newConditions[idx] = { type: value, params: {} };
    } else {
      newConditions[idx] = { ...newConditions[idx], params: { ...newConditions[idx].params, [field]: value } };
    }
    setForm(prev => ({ ...prev, conditions: newConditions }));
  };

  const addCondition = () => {
    setForm(prev => ({
      ...prev,
      conditions: [...prev.conditions, { type: 'no_recent_message', params: { hours: 4 } }],
    }));
  };

  const removeCondition = (idx) => {
    setForm(prev => ({
      ...prev,
      conditions: prev.conditions.filter((_, i) => i !== idx),
    }));
  };

  const handleSave = async () => {
    if (!form.name || !form.message_template) return;
    setSaving(true);
    try {
      await onSave({ ...form, recurrence: form.recurrence || null });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 overflow-auto">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 sticky top-0 bg-white rounded-t-2xl z-10">
          <h3 className="text-base font-bold text-gray-900 flex items-center gap-2">
            {isNew ? <Plus className="w-4 h-4" /> : <Edit3 className="w-4 h-4" />}
            {isNew ? 'New Rule' : `Edit: ${form.name}`}
          </h3>
          <button onClick={onClose} className="p-1.5 hover:bg-gray-100 rounded-lg"><X className="w-4 h-4" /></button>
        </div>

        <div className="p-6 space-y-4">
          {/* Basic Info */}
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <label className="block text-xs font-semibold text-gray-600 mb-1">Rule Name *</label>
              <input
                value={form.name}
                onChange={e => updateField('name', e.target.value)}
                className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                placeholder="e.g., GATE Study Reminder"
              />
            </div>
            <div className="col-span-2">
              <label className="block text-xs font-semibold text-gray-600 mb-1">Description</label>
              <input
                value={form.description}
                onChange={e => updateField('description', e.target.value)}
                className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                placeholder="What this rule does..."
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">Category</label>
              <select
                value={form.category}
                onChange={e => updateField('category', e.target.value)}
                className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm"
              >
                {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">Priority (1-100)</label>
              <input
                type="number"
                min={1}
                max={100}
                value={form.priority}
                onChange={e => updateField('priority', parseInt(e.target.value) || 50)}
                className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm"
              />
            </div>
          </div>

          {/* Conditions */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-semibold text-gray-600">Conditions (AND logic)</label>
              <button onClick={addCondition} className="text-xs text-purple-600 hover:text-purple-800 font-medium flex items-center gap-1">
                <Plus className="w-3 h-3" /> Add
              </button>
            </div>
            <div className="space-y-2">
              {form.conditions.map((c, i) => (
                <div key={i} className="flex items-start gap-2 p-2.5 bg-gray-50 rounded-lg">
                  <select
                    value={c.type}
                    onChange={e => updateCondition(i, 'type', e.target.value)}
                    className="px-2 py-1.5 border border-gray-200 rounded text-xs flex-shrink-0"
                  >
                    {CONDITION_TYPES.map(ct => (
                      <option key={ct.value} value={ct.value}>{ct.label}</option>
                    ))}
                  </select>
                  <div className="flex-1">
                    <input
                      value={JSON.stringify(c.params || {})}
                      onChange={e => {
                        try {
                          const parsed = JSON.parse(e.target.value);
                          const newConds = [...form.conditions];
                          newConds[i] = { ...c, params: parsed };
                          setForm(prev => ({ ...prev, conditions: newConds }));
                        } catch {}
                      }}
                      className="w-full px-2 py-1.5 border border-gray-200 rounded text-xs font-mono"
                      placeholder='{"hour_min": 9, "hour_max": 11}'
                    />
                  </div>
                  <button onClick={() => removeCondition(i)} className="p-1 text-red-400 hover:text-red-600">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Message */}
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">Message Template * <span className="font-normal text-gray-400">(use {'{{fact.name}}'} for placeholders)</span></label>
            <textarea
              value={form.message_template}
              onChange={e => updateField('message_template', e.target.value)}
              rows={3}
              className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-purple-500 focus:border-transparent"
              placeholder="Hey {{fact.name}}! Kya scene hai aaj?"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">Fallback Message</label>
            <input
              value={form.fallback_message}
              onChange={e => updateField('fallback_message', e.target.value)}
              className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm"
              placeholder="Optional fallback if template fails"
            />
          </div>

          {/* Firing Controls */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">Cooldown (h)</label>
              <input
                type="number"
                min={0}
                max={999}
                value={form.cooldown_hours}
                onChange={e => updateField('cooldown_hours', parseFloat(e.target.value) || 22)}
                className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">Threshold</label>
              <input
                type="number"
                min={0}
                max={1}
                step={0.05}
                value={form.relevance_threshold}
                onChange={e => updateField('relevance_threshold', parseFloat(e.target.value) || 0.7)}
                className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">Trigger Type</label>
              <select
                value={form.trigger_type}
                onChange={e => updateField('trigger_type', e.target.value)}
                className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm"
              >
                {TRIGGER_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">Recurrence</label>
              <select
                value={form.recurrence || ''}
                onChange={e => updateField('recurrence', e.target.value)}
                className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm"
              >
                {RECURRENCE_OPTIONS.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
              </select>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-gray-100 sticky bottom-0 bg-white rounded-b-2xl">
          <button onClick={onClose} className="px-4 py-2 text-sm font-medium text-gray-600 hover:text-gray-800">Cancel</button>
          <button
            onClick={handleSave}
            disabled={saving || !form.name || !form.message_template}
            className="px-5 py-2 bg-purple-600 text-white text-sm font-medium rounded-xl hover:bg-purple-700 disabled:opacity-50 flex items-center gap-2"
          >
            {saving ? <div className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" /> : <Save className="w-4 h-4" />}
            {isNew ? 'Create Rule' : 'Save Changes'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════
//  MAIN RULES TAB
// ═══════════════════════════════════════

export default function RulesTab({ userId }) {
  const [globalRules, setGlobalRules] = useState([]);
  const [userRules, setUserRules] = useState([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [genResult, setGenResult] = useState(null);
  const [newRuleIds, setNewRuleIds] = useState(new Set()); // track freshly generated rules
  const [showEditor, setShowEditor] = useState(false);
  const [editingRule, setEditingRule] = useState(null);
  const [deleteConfirm, setDeleteConfirm] = useState(null);
  const [showGlobal, setShowGlobal] = useState(false);
  const [msg, setMsg] = useState(null);

  const fetchRules = useCallback(async () => {
    setLoading(true);
    try {
      const res = await ruleEngineAPI.getUserRules(userId);
      setGlobalRules(res.data?.globalRules || []);
      setUserRules(res.data?.userRules || []);
    } catch (err) {
      console.error('Failed to fetch rules:', err);
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    fetchRules();
  }, [fetchRules]);

  // ── AI Generate Rules ──
  const handleGenerate = async () => {
    setGenerating(true);
    setGenResult(null);
    setMsg(null);
    setNewRuleIds(new Set());
    try {
      const res = await ruleEngineAPI.generateUserRules(userId);
      setGenResult(res.data);

      // Collect IDs of newly added/modified rules so we can highlight + auto-expand them
      const freshIds = new Set(
        (res.data.rules || []).map(r => r.ruleId).filter(Boolean)
      );
      setNewRuleIds(freshIds);

      // Clear "NEW" badges after 30 seconds
      if (freshIds.size > 0) {
        setTimeout(() => setNewRuleIds(new Set()), 30000);
      }

      const total = (res.data.added || 0) + (res.data.modified || 0);
      if (total === 0 && !res.data.error) {
        setMsg({ type: 'success', text: 'AI analysed the user — no new rules needed based on current data.' });
      } else {
        setMsg({ type: 'success', text: `AI generated: +${res.data.added || 0} added, ~${res.data.modified || 0} modified, −${res.data.deleted || 0} deleted` });
      }
      fetchRules();
    } catch (err) {
      setMsg({ type: 'error', text: err.response?.data?.error || 'AI generation failed' });
    } finally {
      setGenerating(false);
    }
  };

  // ── Toggle rule ──
  const handleToggle = async (rule) => {
    try {
      await ruleEngineAPI.toggleUserRule(userId, rule.ruleId);
      fetchRules();
    } catch (err) {
      console.error('Toggle failed:', err);
    }
  };

  // ── Delete rule ──
  const handleDelete = async (rule) => {
    try {
      await ruleEngineAPI.deleteUserRule(userId, rule.ruleId);
      setDeleteConfirm(null);
      setMsg({ type: 'success', text: `Rule "${rule.name}" deleted` });
      fetchRules();
    } catch (err) {
      setMsg({ type: 'error', text: 'Delete failed' });
    }
  };

  // ── Save rule (create/update) ──
  const handleSave = async (ruleData) => {
    try {
      if (editingRule) {
        await ruleEngineAPI.updateUserRule(userId, ruleData.ruleId, ruleData);
        setMsg({ type: 'success', text: `Rule "${ruleData.name}" updated` });
      } else {
        await ruleEngineAPI.createUserRule(userId, ruleData);
        setMsg({ type: 'success', text: `Rule "${ruleData.name}" created` });
        // Mark it as new so it highlights on appearance
        setNewRuleIds(prev => new Set([...prev, ruleData.ruleId]));
        setTimeout(() => setNewRuleIds(new Set()), 30000);
      }
      setShowEditor(false);
      setEditingRule(null);
      fetchRules();
    } catch (err) {
      setMsg({ type: 'error', text: err.response?.data?.error || 'Save failed' });
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-10">
        <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-purple-600" />
      </div>
    );
  }

  const enabledUser = userRules.filter(r => r.enabled).length;
  const totalActive = globalRules.filter(r => r.enabled).length + enabledUser;

  return (
    <div className="space-y-4">
      {/* RuleEditor Modal */}
      {showEditor && (
        <RuleEditor
          rule={editingRule}
          onSave={handleSave}
          onClose={() => { setShowEditor(false); setEditingRule(null); }}
        />
      )}

      {/* Delete Confirmation */}
      {deleteConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="bg-white rounded-2xl shadow-xl p-6 w-full max-w-sm mx-4">
            <div className="flex items-center gap-3 mb-4">
              <div className="p-2 bg-red-100 rounded-xl"><Trash2 className="w-5 h-5 text-red-600" /></div>
              <h3 className="text-base font-bold text-gray-900">Delete Rule?</h3>
            </div>
            <p className="text-sm text-gray-600 mb-4">
              Delete <strong>"{deleteConfirm.name}"</strong>? This cannot be undone.
            </p>
            <div className="flex gap-3">
              <button onClick={() => setDeleteConfirm(null)} className="flex-1 py-2 px-4 rounded-xl border border-gray-200 text-sm font-medium text-gray-700 hover:bg-gray-50">Cancel</button>
              <button onClick={() => handleDelete(deleteConfirm)} className="flex-1 py-2 px-4 rounded-xl bg-red-600 text-white text-sm font-medium hover:bg-red-700 flex items-center justify-center gap-2">
                <Trash2 className="w-4 h-4" /> Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Header Stats Bar */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2 text-sm">
            <Bot className="w-4 h-4 text-purple-600" />
            <span className="font-semibold text-gray-900">{totalActive}</span>
            <span className="text-gray-500">active rules</span>
          </div>
          <div className="flex items-center gap-2 text-sm text-gray-400">
            <Shield className="w-3.5 h-3.5" /> {globalRules.filter(r => r.enabled).length} global
            <span className="px-1">·</span>
            <Sparkles className="w-3.5 h-3.5 text-violet-500" /> {enabledUser} custom
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={handleGenerate}
            disabled={generating}
            className="text-xs font-medium px-3 py-1.5 bg-gradient-to-r from-violet-500 to-purple-600 text-white rounded-lg hover:from-violet-600 hover:to-purple-700 disabled:opacity-50 flex items-center gap-1.5"
          >
            {generating ? (
              <div className="w-3.5 h-3.5 border-2 border-white/40 border-t-white rounded-full animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            {generating ? 'Generating...' : 'AI Generate Rules'}
          </button>
          <button
            onClick={() => { setEditingRule(null); setShowEditor(true); }}
            className="text-xs font-medium px-3 py-1.5 bg-white border border-gray-200 text-gray-700 rounded-lg hover:bg-gray-50 flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" /> Add Rule
          </button>
          <button
            onClick={fetchRules}
            className="p-1.5 hover:bg-gray-100 rounded-lg text-gray-400 hover:text-gray-600"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Message Banner */}
      {msg && (
        <div className={`flex items-center gap-2 text-sm px-4 py-2.5 rounded-xl ${
          msg.type === 'success' ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'
        }`}>
          {msg.type === 'success' ? <CheckCircle className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
          {msg.text}
          <button onClick={() => setMsg(null)} className="ml-auto p-0.5 hover:bg-white/50 rounded"><X className="w-3.5 h-3.5" /></button>
        </div>
      )}

      {/* User Custom Rules */}
      <div>
        <h3 className="text-sm font-semibold text-gray-700 mb-2 flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-violet-500" /> User-Specific Rules
          <span className="text-xs font-normal text-gray-400">({userRules.length})</span>
          {newRuleIds.size > 0 && (
            <span className="text-[10px] font-bold px-1.5 py-0.5 bg-violet-500 text-white rounded-full">
              {newRuleIds.size} new
            </span>
          )}
        </h3>
        {userRules.length > 0 ? (
          <div className="space-y-2">
            {/* Sort: new rules first, then by priority */}
            {[...userRules]
              .sort((a, b) => {
                const aNew = newRuleIds.has(a.ruleId) ? 1 : 0;
                const bNew = newRuleIds.has(b.ruleId) ? 1 : 0;
                if (aNew !== bNew) return bNew - aNew;
                return (b.priority || 0) - (a.priority || 0);
              })
              .map(rule => (
                <RuleCard
                  key={rule.ruleId}
                  rule={rule}
                  isGlobal={false}
                  isNew={newRuleIds.has(rule.ruleId)}
                  defaultExpanded={newRuleIds.has(rule.ruleId)}
                  onToggle={handleToggle}
                  onEdit={rule => { setEditingRule(rule); setShowEditor(true); }}
                  onDelete={rule => setDeleteConfirm(rule)}
                />
              ))
            }
          </div>
        ) : (
          <div className="bg-gray-50 rounded-xl p-6 text-center text-gray-400 text-sm">
            <Sparkles className="w-8 h-8 mx-auto mb-2 text-gray-300" />
            No custom rules yet. Click <strong>"AI Generate Rules"</strong> to create personalized rules based on this user's data.
          </div>
        )}
      </div>

      {/* Global Rules (collapsible) */}
      <div>
        <button
          onClick={() => setShowGlobal(!showGlobal)}
          className="text-sm font-semibold text-gray-700 mb-2 flex items-center gap-2 hover:text-gray-900"
        >
          <Shield className="w-4 h-4 text-gray-500" /> Global Rules
          <span className="text-xs font-normal text-gray-400">({globalRules.length})</span>
          {showGlobal ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
        {showGlobal && (
          <div className="space-y-2">
            {globalRules.map(rule => (
              <RuleCard
                key={rule.id}
                rule={{ ...rule, ruleId: rule.id }}
                isGlobal={true}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
