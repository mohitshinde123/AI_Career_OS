import {
  Award,
  BookOpen,
  ClipboardCheck,
  Code2,
  FileCode2,
  FileText,
  FolderGit2,
  GitPullRequest,
  Globe,
  Link2,
  MessageSquare,
  Video,
} from 'lucide-react';
import { formatArtifactType } from '../../utils/formatters.js';
import GitHubMark from './GitHubMark.jsx';

const ICON_MAP = Object.freeze({
  Globe,
  FileText,
  BookOpen,
  Code2,
  GitPullRequest,
  ClipboardCheck,
  MessageSquareCheck: MessageSquare,
  Video,
  Award,
  FolderGit2,
  Link2,
  FileCode2,
});

export function ArtifactTypeIcon({ type, iconName, className = 'h-3.5 w-3.5' }) {
  const resolvedIconName = iconName || formatArtifactType(type).iconName;

  if (resolvedIconName === 'Github') {
    return <GitHubMark className={className} />;
  }

  const IconComponent = ICON_MAP[resolvedIconName] || FileCode2;
  return <IconComponent className={className} aria-hidden="true" />;
}

export function ArtifactTypeBadge({ type, className = '' }) {
  const meta = formatArtifactType(type);
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)] ${className}`.trim()}
    >
      <ArtifactTypeIcon iconName={meta.iconName} className="h-3 w-3 shrink-0 text-[var(--text-secondary)]" />
      <span className="whitespace-nowrap">{meta.label}</span>
    </span>
  );
}

export default ArtifactTypeIcon;
