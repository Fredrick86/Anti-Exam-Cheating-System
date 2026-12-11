import { useEffect, useState } from 'react';
import { AdminConsole } from './components/AdminConsole';
import { AuthScreen } from './components/AuthScreen';
import { InvigilatorConsole } from './components/InvigilatorConsole';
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
    const params = new URLSearchParams(window.location.search);
    return params.get('mode') === 'student' || window.location.hash === '#student';
  });

  useEffect(() => {
    const handleStorageSync = () => {
      setActiveSession(loadActiveSession());
      setStudents(loadStudents());
      setIncidents(loadIncidents());
    };
    window.addEventListener('storage', handleStorageSync);
    return () => window.removeEventListener('storage', handleStorageSync);
  }, []);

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
  };

  const handleStudentSelfCheckInUpdate = (nextSession: ExamSession) => {
    setActiveSession(nextSession);
    saveActiveSession(nextSession);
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
