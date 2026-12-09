import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ProtectedRoute } from './components/ProtectedRoute';
import { Layout } from './components/Layout';

import { LandingPage } from './pages/LandingPage';
import { RegisterPage } from './pages/RegisterPage';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { MyDocumentsPage } from './pages/MyDocumentsPage';
import { SharedWithMePage } from './pages/SharedWithMePage';
import { UploadDocumentPage } from './pages/UploadDocumentPage';
import { DocumentDetailsPage } from './pages/DocumentDetailsPage';
import { ShareManagementPage } from './pages/ShareManagementPage';
import { AuditTrailPage } from './pages/AuditTrailPage';
import { ProfilePage } from './pages/ProfilePage';
import { AdminDashboardPage } from './pages/AdminDashboardPage';

function WithLayout({ children, requireAdmin = false }) {
  return (
    <ProtectedRoute requireAdmin={requireAdmin}>
      <Layout>{children}</Layout>
    </ProtectedRoute>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/login" element={<LoginPage />} />

          <Route
            path="/dashboard"
            element={
              <WithLayout>
                <DashboardPage />
              </WithLayout>
            }
          />
          <Route
            path="/documents"
            element={
              <WithLayout>
                <MyDocumentsPage />
              </WithLayout>
            }
          />
          <Route
            path="/shared"
            element={
              <WithLayout>
                <SharedWithMePage />
              </WithLayout>
            }
          />
          <Route
            path="/upload"
            element={
              <WithLayout>
                <UploadDocumentPage />
              </WithLayout>
            }
          />
          <Route
            path="/documents/:id"
            element={
              <WithLayout>
                <DocumentDetailsPage />
              </WithLayout>
            }
          />
          <Route
            path="/documents/:id/shares"
            element={
              <WithLayout>
                <ShareManagementPage />
              </WithLayout>
            }
          />
          <Route
            path="/audit"
            element={
              <WithLayout>
                <AuditTrailPage />
              </WithLayout>
            }
          />
          <Route
            path="/profile"
            element={
              <WithLayout>
                <ProfilePage />
              </WithLayout>
            }
          />
          <Route
            path="/admin"
            element={
              <WithLayout requireAdmin>
                <AdminDashboardPage />
              </WithLayout>
            }
          />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
