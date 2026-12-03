import { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from './components/auth/ProtectedRoute';
import { DashboardPage } from './pages/DashboardPage';
import { GitHubCallbackPage } from './pages/GitHubCallbackPage';
import { InterviewWorkspacePage } from './pages/InterviewWorkspacePage';
import { JoinInterviewByInvitePage } from './pages/JoinInterviewByInvitePage';
import { JoinRoomByInvitePage } from './pages/JoinRoomByInvitePage';
import { LandingPage } from './pages/LandingPage';
import { LoginPage } from './pages/LoginPage';
import { ProfilePage } from './pages/ProfilePage';
import { ProjectWorkspacePage } from './pages/ProjectWorkspacePage';
import { RegisterPage } from './pages/RegisterPage';
import { RoomWorkspacePage } from './pages/RoomWorkspacePage';
import { WorkspaceShellPage } from './pages/WorkspaceShellPage';
import { useAuthStore } from './store/useAuthStore';

export function App() {
  const initializeAuth = useAuthStore((state) => state.initializeAuth);

  useEffect(() => {
    void initializeAuth();
  }, [initializeAuth]);

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route
          path="/dashboard"
          element={
            <ProtectedRoute>
              <DashboardPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/projects/:projectId"
          element={
            <ProtectedRoute>
              <ProjectWorkspacePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/rooms/join/:token"
          element={
            <ProtectedRoute>
              <JoinRoomByInvitePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/rooms/:roomId"
          element={
            <ProtectedRoute>
              <RoomWorkspacePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/interviews/join/:token"
          element={
            <ProtectedRoute>
              <JoinInterviewByInvitePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/interviews/:interviewId"
          element={
            <ProtectedRoute>
              <InterviewWorkspacePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/workspace"
          element={
            <ProtectedRoute>
              <WorkspaceShellPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/github/callback"
          element={
            <ProtectedRoute>
              <GitHubCallbackPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/profile"
          element={
            <ProtectedRoute>
              <ProfilePage />
            </ProtectedRoute>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
