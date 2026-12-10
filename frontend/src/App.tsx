import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from './components/auth/ProtectedRoute';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { PageLoader } from './components/ui/PageLoader';
import { DashboardPage } from './pages/DashboardPage';
import { LandingPage } from './pages/LandingPage';
import { LoginPage } from './pages/LoginPage';
import { ProfilePage } from './pages/ProfilePage';
import { RegisterPage } from './pages/RegisterPage';
import { useAuthStore } from './store/useAuthStore';

const ProjectWorkspacePage = lazy(() =>
  import('./pages/ProjectWorkspacePage').then((m) => ({
    default: m.ProjectWorkspacePage,
  })),
);
const JoinRoomByInvitePage = lazy(() =>
  import('./pages/JoinRoomByInvitePage').then((m) => ({
    default: m.JoinRoomByInvitePage,
  })),
);
const RoomWorkspacePage = lazy(() =>
  import('./pages/RoomWorkspacePage').then((m) => ({
    default: m.RoomWorkspacePage,
  })),
);
const JoinInterviewByInvitePage = lazy(() =>
  import('./pages/JoinInterviewByInvitePage').then((m) => ({
    default: m.JoinInterviewByInvitePage,
  })),
);
const InterviewWorkspacePage = lazy(() =>
  import('./pages/InterviewWorkspacePage').then((m) => ({
    default: m.InterviewWorkspacePage,
  })),
);
const WorkspaceShellPage = lazy(() =>
  import('./pages/WorkspaceShellPage').then((m) => ({
    default: m.WorkspaceShellPage,
  })),
);
const GitHubCallbackPage = lazy(() =>
  import('./pages/GitHubCallbackPage').then((m) => ({
    default: m.GitHubCallbackPage,
  })),
);
const CheckEmailPage = lazy(() =>
  import('./pages/CheckEmailPage').then((m) => ({
    default: m.CheckEmailPage,
  })),
);
const VerifyEmailPage = lazy(() =>
  import('./pages/VerifyEmailPage').then((m) => ({
    default: m.VerifyEmailPage,
  })),
);
const ForgotPasswordPage = lazy(() =>
  import('./pages/ForgotPasswordPage').then((m) => ({
    default: m.ForgotPasswordPage,
  })),
);
const ResetPasswordPage = lazy(() =>
  import('./pages/ResetPasswordPage').then((m) => ({
    default: m.ResetPasswordPage,
  })),
);
const ReviewInvitationPage = lazy(() =>
  import('./pages/ReviewInvitationPage').then((m) => ({
    default: m.ReviewInvitationPage,
  })),
);

export function App() {
  const initializeAuth = useAuthStore((state) => state.initializeAuth);

  useEffect(() => {
    void initializeAuth();
  }, [initializeAuth]);

  return (
    <BrowserRouter>
      <ErrorBoundary fallbackTitle="ASTROCODE encountered an unexpected page error">
        <Suspense fallback={<PageLoader />}>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/check-email" element={<CheckEmailPage />} />
            <Route path="/verify-email" element={<VerifyEmailPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
            <Route
              path="/invitations/:invitationId"
              element={
                <ProtectedRoute>
                  <ReviewInvitationPage />
                </ProtectedRoute>
              }
            />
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
        </Suspense>
      </ErrorBoundary>
    </BrowserRouter>
  );
}

export default App;
