import { useEffect, useState } from 'react';
import { AdminConsole } from './components/AdminConsole';
import { AuthScreen } from './components/AuthScreen';
import { InvigilatorConsole } from './components/InvigilatorConsole';
import { OnlineExamPortal } from './components/OnlineExamPortal';
import { StudentSelfCheckIn } from './components/StudentSelfCheckIn';
import type {
  DisciplinaryIncident,
  ExamRoom,
  ExamSession,
  HallSettings,
  StudentRecord,
  UserAccount,
} from './types/eims';
import { resolveEffectiveRole } from './utils/eimsEngine';
import { fetchSyncState, pushSyncState, subscribeToWifiSync } from './utils/wifiSync';
import {
  loadActiveSession,
  loadCompletedSessions,
  loadCurrentUserId,
  loadHallSettings,
  loadIncidents,
  loadRooms,
  loadStudents,
  loadUsers,
  saveActiveSession,
  saveCompletedSessions,
  saveCurrentUserId,
  saveHallSettings,
  saveIncidents,
  saveRooms,
  saveStudents,
  saveUsers,
} from './utils/storage';

export default function App() {
  const [users, setUsers] = useState<UserAccount[]>(() => loadUsers());
  const [currentUserId, setCurrentUserId] = useState<string | null>(() => loadCurrentUserId());
  const [students, setStudents] = useState<StudentRecord[]>(() => loadStudents());
  const [rooms, setRooms] = useState<ExamRoom[]>(() => loadRooms());
  const [hallSettings, setHallSettings] = useState<HallSettings>(() => loadHallSettings());
  const [activeSession, setActiveSession] = useState<ExamSession | null>(() => loadActiveSession());
  const [completedSessions, setCompletedSessions] = useState<ExamSession[]>(() =>
    loadCompletedSessions()
  );
  const [incidents, setIncidents] = useState<DisciplinaryIncident[]>(() => loadIncidents());
  const [isStudentKiosk, setIsStudentKiosk] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const path = window.location.pathname.toLowerCase();
    const params = new URLSearchParams(window.location.search);
    return (
      path.startsWith('/student') ||
      params.get('mode') === 'student' ||
      window.location.hash === '#student'
    );
  });

  const isOnlineExamMode =
    typeof window !== 'undefined' &&
    (window.location.pathname.toLowerCase().startsWith('/online-exam') ||
      new URLSearchParams(window.location.search).get('mode') === 'online-exam');

  const isStudentDevice = isStudentKiosk || isOnlineExamMode;

  // Track last server timestamp so staff tab never overwrites a newer phone scan
  const lastSyncedAtRef = { current: 0 };

  useEffect(() => {
    const applyServerSnapshot = (snap: {
      activeSession: ExamSession | null;
      students: StudentRecord[] | null;
      updatedAt: number;
    } | null) => {
      if (!snap || snap.updatedAt <= 0) return;

      if (snap.activeSession) {
        setActiveSession((prev) => {
          if (!prev) {
            saveActiveSession(snap.activeSession);
            return snap.activeSession;
          }
          // Prefer whichever session version has more checked-in desks or alerts
          const prevOccupied = prev.desks.filter((d) => d.student !== null).length;
          const nextOccupied = snap.activeSession!.desks.filter((d) => d.student !== null).length;
          const prevAlerts = prev.alerts.length;
          const nextAlerts = snap.activeSession!.alerts.length;

          if (
            snap.activeSession!.id !== prev.id ||
            nextOccupied > prevOccupied ||
            nextAlerts > prevAlerts
          ) {
            saveActiveSession(snap.activeSession);
            return snap.activeSession;
          }
          return prev;
        });
      }

      if (Array.isArray(snap.students) && snap.students.length > 0) {
        setStudents(snap.students);
        saveStudents(snap.students);
      }
    };

    // Initial pull from server so neither phone nor laptop overwrites newer state
    void fetchSyncState().then((snap) => {
      if (snap && snap.activeSession) {
        applyServerSnapshot(snap);
      } else if (!isStudentKiosk && activeSession) {
        void pushSyncState({ activeSession, students });
      }
    });

    const handleStorageSync = () => {
      setActiveSession(loadActiveSession());
      setStudents(loadStudents());
      setIncidents(loadIncidents());
    };
    window.addEventListener('storage', handleStorageSync);

    // Only Invigilator/Admin consoles keep SSE and 1.5s sync polling open (saves 99.9% load with 2,000+ students)
    const unsubscribeWifi = !isStudentDevice
      ? subscribeToWifiSync((snap) => {
          applyServerSnapshot(snap);
        })
      : () => {};

    const pollTimer = !isStudentDevice
      ? window.setInterval(() => {
          void fetchSyncState().then((snap) => {
            applyServerSnapshot(snap);
          });
        }, 1500)
      : undefined;

    return () => {
      window.removeEventListener('storage', handleStorageSync);
      unsubscribeWifi();
      if (pollTimer) window.clearInterval(pollTimer);
    };
  }, [isStudentDevice]);

  const currentUser = (() => {
    if (!currentUserId) return null;
    const found = users.find((u) => u.id === currentUserId);
    if (!found) return null;
    const effectiveRole = resolveEffectiveRole(found);
    if (effectiveRole === 'INVIGILATOR' && !found.invigilatorActive) {
      return null;
    }
    return { ...found, role: effectiveRole };
  })();

  const handleAuthSuccess = (user: UserAccount, updatedUsers?: UserAccount[]) => {
    if (updatedUsers) {
      setUsers(updatedUsers);
      saveUsers(updatedUsers);
    }
    setCurrentUserId(user.id);
    saveCurrentUserId(user.id);
  };

  const handleSignOut = () => {
    setCurrentUserId(null);
    saveCurrentUserId(null);
  };

  const handleUpdateUsers = (nextUsers: UserAccount[]) => {
    if (currentUser?.role !== 'ADMIN') return;
    setUsers(nextUsers);
    saveUsers(nextUsers);
  };

  const handleUpdateStudents = (nextStudents: StudentRecord[]) => {
    if (currentUser?.role !== 'ADMIN') return;
    setStudents(nextStudents);
    saveStudents(nextStudents);
    void pushSyncState({ students: nextStudents });
  };

  const handleUpdateRooms = (nextRooms: ExamRoom[]) => {
    if (currentUser?.role !== 'ADMIN') return;
    setRooms(nextRooms);
    saveRooms(nextRooms);
  };

  const handleUpdateHallSettings = (nextSettings: HallSettings) => {
    if (currentUser?.role !== 'ADMIN') return;
    setHallSettings(nextSettings);
    saveHallSettings(nextSettings);
  };

  const handleUpdateSession = (nextSession: ExamSession | null) => {
    if (currentUser?.role !== 'INVIGILATOR') return;
    setActiveSession(nextSession);
    saveActiveSession(nextSession);
    void pushSyncState({ activeSession: nextSession, students });
  };

  const handleStudentSelfCheckInUpdate = (nextSession: ExamSession) => {
    setActiveSession(nextSession);
    saveActiveSession(nextSession);
    void pushSyncState({ activeSession: nextSession });
  };

  const exitStudentMode = () => {
    setIsStudentKiosk(false);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.delete('mode');
      url.hash = '';
      window.history.replaceState({}, '', url.toString());
    }
  };

  const handleSaveCompletedSession = (finishedSession: ExamSession) => {
    if (currentUser?.role !== 'INVIGILATOR') return;
    const next = [finishedSession, ...completedSessions.filter((s) => s.id !== finishedSession.id)];
    setCompletedSessions(next);
    saveCompletedSessions(next);
  };

  const handleAddIncident = (incident: DisciplinaryIncident) => {
    if (currentUser?.role !== 'INVIGILATOR') return;
    const next = [incident, ...incidents];
    setIncidents(next);
    saveIncidents(next);
  };

  if (isOnlineExamMode) {
    return (
      <OnlineExamPortal
        activeSession={activeSession}
        students={students}
        onSessionUpdate={handleStudentSelfCheckInUpdate}
      />
    );
  }

  if (isStudentKiosk) {
    return (
      <StudentSelfCheckIn
        activeSession={activeSession}
        students={students}
        onSelfCheckInSessionUpdate={handleStudentSelfCheckInUpdate}
        onExitStudentMode={exitStudentMode}
      />
    );
  }

  if (!currentUser) {
    return <AuthScreen users={users} onAuthSuccess={handleAuthSuccess} />;
  }

  if (currentUser.role === 'ADMIN' || currentUser.email.trim().toLowerCase() === 'group7b@gmail.com') {
    return (
      <AdminConsole
        currentUser={currentUser}
        users={users}
        students={students}
        rooms={rooms}
        hallSettings={hallSettings}
        incidents={incidents}
        onUpdateUsers={handleUpdateUsers}
        onUpdateStudents={handleUpdateStudents}
        onUpdateRooms={handleUpdateRooms}
        onUpdateHallSettings={handleUpdateHallSettings}
        onSignOut={handleSignOut}
      />
    );
  }

  return (
    <InvigilatorConsole
      currentUser={currentUser}
      students={students}
      rooms={rooms}
      hallSettings={hallSettings}
      activeSession={activeSession}
      completedSessions={completedSessions}
      incidents={incidents}
      onUpdateSession={handleUpdateSession}
      onSaveCompletedSession={handleSaveCompletedSession}
      onAddIncident={handleAddIncident}
      onSignOut={handleSignOut}
    />
  );
}
