
import React from "react";
import {
  Navigate,
  Route,
  Routes
} from "react-router-dom";

import { useApp } from "./context/AppContext";
import AppLayout from "./layout/AppLayout";
import Toast from "./components/Toast";
import AiLimitDialog from "./components/AiLimitDialog";
import { ForgotPassword, ResetPassword, VerifyEmail } from "./pages/AccountRecovery";
import OAuthCallback from "./pages/OAuthCallback";

import Landing from "./pages/Landing";
import Login from "./pages/Login";
import Register from "./pages/Register";
import Dashboard from "./pages/Dashboard";
import CreateProject from "./pages/CreateProject";
import Projects from "./pages/Projects";
import ProjectOverview from "./pages/ProjectOverview";
import Workspace from "./pages/Workspace";
import GitHub from "./pages/GitHub";
import ManageGit from "./pages/ManageGit";
import Vercel from "./pages/Vercel";
import ManageVercel from "./pages/ManageVercel";
import Settings from "./pages/Settings";
import Help from "./pages/Help";
import SharedProjects from "./pages/SharedProjects";
import UseTemplate from "./pages/UseTemplate";
import Deployments from "./pages/Deployments";
import BackendIntegration from "./pages/BackendIntegration";

function Protected({ children }) {
  const { user } = useApp();

  return user
    ? <AppLayout>{children}</AppLayout>
    : <Navigate to="/login" replace />;
}

export default function App() {
  const { user } = useApp();

  return (
    <>
      <Routes>
        <Route
          path="/"
          element={<Landing />}
        />

        <Route
          path="/login"
          element={
            user
              ? <Navigate to="/dashboard" replace />
              : <Login />
          }
        />

        <Route
          path="/register"
          element={
            user
              ? <Navigate to="/dashboard" replace />
              : <Register />
          }
        />

        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/verify-email" element={<VerifyEmail />} />
        <Route path="/oauth/callback" element={<OAuthCallback />} />

        <Route
          path="/dashboard"
          element={
            <Protected>
              <Dashboard />
            </Protected>
          }
        />

        <Route
          path="/create-project"
          element={
            <Protected>
              <CreateProject />
            </Protected>
          }
        />

        <Route
          path="/projects"
          element={
            <Protected>
              <Projects />
            </Protected>
          }
        />

        <Route
          path="/projects/:id"
          element={
            <Protected>
              <ProjectOverview />
            </Protected>
          }
        />

        <Route
          path="/projects/:id/workspace"
          element={
            <Protected>
              <Workspace />
            </Protected>
          }
        />

        <Route
          path="/github"
          element={
            <Protected>
              <GitHub />
            </Protected>
          }
        />

        <Route
          path="/github/manage/:id"
          element={
            <Protected>
              <ManageGit />
            </Protected>
          }
        />

        <Route
          path="/vercel"
          element={
            <Protected>
              <Vercel />
            </Protected>
          }
        />

        <Route
          path="/vercel/manage/:id"
          element={
            <Protected>
              <ManageVercel />
            </Protected>
          }
        />

        <Route
          path="/shared-projects"
          element={
            <Protected>
              <SharedProjects />
            </Protected>
          }
        />

        <Route
          path="/templates"
          element={
            <Protected>
              <UseTemplate />
            </Protected>
          }
        />

        <Route
          path="/deployments"
          element={
            <Protected>
              <Deployments />
            </Protected>
          }
        />

        <Route
          path="/backend-integration"
          element={
            <Protected>
              <BackendIntegration />
            </Protected>
          }
        />

        <Route
          path="/settings"
          element={
            <Protected>
              <Settings />
            </Protected>
          }
        />

        <Route
          path="/help"
          element={
            <Protected>
              <Help />
            </Protected>
          }
        />

        <Route
          path="*"
          element={
            <Navigate
              to={user ? "/dashboard" : "/"}
              replace
            />
          }
        />
      </Routes>

      <Toast />
      <AiLimitDialog />
    </>
  );
}
