import { Calendar, Clock, X } from 'lucide-react';
import type { DateTimeParts } from '../../utils/dateTimeFilter';

interface DateTimeFieldProps {
  label: string;
  value: DateTimeParts;
  onChange: (value: DateTimeParts) => void;
  defaultTime?: string;
  disabled?: boolean;
}

export default function DateTimeField({
  label,
  value,
  onChange,
  defaultTime = '00:00',
  disabled = false,
}: DateTimeFieldProps) {
  const hasValue = Boolean(value.date || value.time);

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-mono uppercase tracking-wider text-slate-500">{label}</span>
        {hasValue && !disabled && (
          <button
            type="button"
            onClick={() => onChange({ date: '', time: '' })}
            className="inline-flex items-center gap-1 text-[10px] font-mono text-slate-500 hover:text-slate-300"
          >
            <X className="h-3 w-3" />
            Clear
          </button>
        )}
      </div>
      <div className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] gap-2">
        <div className="relative">
          <Calendar className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
          <input
            type="date"
            disabled={disabled}
            value={value.date}
            onChange={(e) => onChange({ ...value, date: e.target.value })}
            className="datetime-input w-full rounded-lg border border-slate-800 bg-slate-950 py-2.5 pl-9 pr-3 text-xs font-mono text-slate-200 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:opacity-50"
          />
        </div>
        <div className="relative">
          <Clock className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
          <input
            type="time"
            disabled={disabled || !value.date}
            value={value.time}
            placeholder={defaultTime}
            onChange={(e) => onChange({ ...value, time: e.target.value })}
            className="datetime-input w-full rounded-lg border border-slate-800 bg-slate-950 py-2.5 pl-9 pr-3 text-xs font-mono text-slate-200 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:opacity-50"
          />
        </div>
      </div>
    </div>
  );
}

interface TimeRangePresetsProps {
  onPreset: (hours: number) => void;
  onClear: () => void;
}

export function TimeRangePresets({ onPreset, onClear }: TimeRangePresetsProps) {
  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" onClick={() => onPreset(1)} className="filter-chip">
        Last 1h
      </button>
      <button type="button" onClick={() => onPreset(24)} className="filter-chip">
        Last 24h
      </button>
      <button type="button" onClick={() => onPreset(24 * 7)} className="filter-chip">
        Last 7d
      </button>
      <button type="button" onClick={onClear} className="filter-chip">
        Clear range
      </button>
    </div>
  );
}

interface FilterSelectProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  disabled?: boolean;
}

export function FilterSelect({ label, value, onChange, options, disabled }: FilterSelectProps) {
  return (
    <label className="block space-y-1.5">
      <span className="text-[10px] font-mono uppercase tracking-wider text-slate-500">{label}</span>
      <select
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-2.5 text-xs font-mono text-slate-200 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:opacity-50"
      >
        {options.map((opt) => (
          <option key={opt.value || '__all'} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </label>
  );
}
