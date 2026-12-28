import { BookOpen, Code2, Languages, Sparkles } from 'lucide-react';
import { MODE_CONFIG, type StudyMode } from '../types/recall';

export function ModeIcon({ mode, className = 'w-4 h-4' }: { mode: StudyMode; className?: string }) {
  switch (mode) {
    case 'english':
      return <Languages className={className} />;
    case 'quran':
      return <BookOpen className={className} />;
    case 'programming':
      return <Code2 className={className} />;
    case 'general':
      return <Sparkles className={className} />;
  }
}

export function ModeBadge({ mode }: { mode: StudyMode }) {
  const meta = MODE_CONFIG[mode];
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${meta.badgeClass}`}
    >
      <ModeIcon mode={mode} className="w-3.5 h-3.5" />
      {meta.shortLabel}
    </span>
  );
}
