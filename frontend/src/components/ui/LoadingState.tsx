import { Loader2 } from 'lucide-react';

interface LoadingStateProps {
  label?: string;
  compact?: boolean;
}

export default function LoadingState({ label = 'Loading…', compact = false }: LoadingStateProps) {
  return (
    <div
      className={`flex flex-col items-center justify-center text-center ${
        compact ? 'py-10' : 'py-16'
      }`}
    >
      <Loader2 className="h-6 w-6 text-indigo-400 animate-spin mb-3" />
      <p className="text-xs font-medium text-slate-400 tracking-wide">{label}</p>
    </div>
  );
}
