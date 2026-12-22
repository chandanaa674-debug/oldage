import { useEffect, useState } from 'react';
import { fetchAuthenticatedBlobUrl } from '../api/client';

interface AvatarProps {
  name: string;
  photoUrl?: string | null;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_MAP = {
  sm: 'h-9 w-9 text-xs',
  md: 'h-11 w-11 text-sm',
  lg: 'h-16 w-16 text-lg',
  xl: 'h-24 w-24 text-2xl',
};

function getInitials(name: string): string {
  const cleaned = name.replace(/\(sample\)/gi, '').replace(/^dr\.\s*/i, '').trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'MM';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function Avatar({ name, photoUrl, size = 'md', className = '' }: AvatarProps) {
  const [resolvedSrc, setResolvedSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
    if (!photoUrl) {
      setResolvedSrc(null);
      return;
    }
    if (photoUrl.startsWith('/api/files/')) {
      let active = true;
      let objectUrl: string | null = null;
      fetchAuthenticatedBlobUrl(photoUrl)
        .then((url) => {
          objectUrl = url;
          if (active) setResolvedSrc(url);
        })
        .catch(() => {
          if (active) setFailed(true);
        });
      return () => {
        active = false;
        if (objectUrl) URL.revokeObjectURL(objectUrl);
      };
    }
    setResolvedSrc(photoUrl);
  }, [photoUrl]);

  const sizeClass = SIZE_MAP[size];

  if (resolvedSrc && !failed) {
    return (
      <img
        src={resolvedSrc}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`${sizeClass} shrink-0 rounded-xl object-cover border border-line bg-teal-soft ${className}`}
      />
    );
  }

  return (
    <div
      aria-label={name}
      className={`${sizeClass} shrink-0 rounded-xl bg-teal-soft border border-teal-border text-teal-deep font-display font-semibold flex items-center justify-center select-none ${className}`}
    >
      {getInitials(name)}
    </div>
  );
}
