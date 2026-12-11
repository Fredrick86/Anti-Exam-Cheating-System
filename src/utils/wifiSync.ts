import type { ExamSession, StudentRecord } from '../types/eims';

export interface SyncSnapshot {
  activeSession: ExamSession | null;
  students: StudentRecord[] | null;
  updatedAt: number;
}

export async function pushSyncState(patch: {
  activeSession?: ExamSession | null;
  students?: StudentRecord[];
}): Promise<void> {
  try {
    await fetch('/api/sync/state', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
  } catch {
    // Gracefully fallback to localStorage when running static preview without dev server
  }
}

export async function fetchSyncState(): Promise<SyncSnapshot | null> {
  try {
    const res = await fetch('/api/sync/state');
    if (!res.ok) return null;
    return (await res.json()) as SyncSnapshot;
  } catch {
    return null;
  }
}

export async function getShareableStudentUrl(): Promise<string> {
  if (typeof window !== 'undefined') {
    const host = window.location.hostname;
    const isLocal =
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      /^192.168.|^10.|^172.(1[6-9]|2d|3[01])./.test(host);

    if (!isLocal) {
      return `${window.location.origin}/student?mode=student`;
    }
  }

  const currentPort = typeof window !== 'undefined' ? window.location.port || '3000' : '3000';
  const fallback =
    typeof window !== 'undefined'
      ? `${window.location.protocol}//${window.location.hostname}:${currentPort}/student?mode=student`
      : 'http://localhost:3000/student?mode=student';

  try {
    const res = await fetch('/api/sync/network');
    if (!res.ok) return fallback;
    const data = (await res.json()) as { ip?: string; studentUrl?: string };
    if (data.ip && data.ip !== 'localhost') {
      return `http://${data.ip}:${currentPort}/student?mode=student`;
    }
    return data.studentUrl || fallback;
  } catch {
    return fallback;
  }
}

export function subscribeToWifiSync(
  onSnapshot: (snapshot: SyncSnapshot) => void
): () => void {
  if (typeof window === 'undefined' || typeof EventSource === 'undefined') {
    return () => {};
  }

  const es = new EventSource('/api/sync/stream');
  es.onmessage = (event) => {
    try {
      const parsed = JSON.parse(event.data) as SyncSnapshot;
      onSnapshot(parsed);
    } catch {
      // Ignore malformed frames
    }
  };

  return () => {
    es.close();
  };
}
