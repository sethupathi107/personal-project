
import React from "react";
import { NavLink, Link } from "react-router-dom";
import {
  Code2, LayoutDashboard, Plus, FolderKanban,
  Github, Triangle, Settings, Sparkles, Users, LayoutTemplate, History, Server
} from "lucide-react";
import { useApp } from "../context/AppContext";

const items = [
  ["Dashboard", "/dashboard", LayoutDashboard],
  ["Create Project", "/create-project", Plus],
  ["My Projects", "/projects", FolderKanban],
  ["Shared Projects", "/shared-projects", Users],
  ["Use Template", "/templates", LayoutTemplate],
  ["GitHub Integration", "/github", Github],
  ["Vercel Deployment", "/vercel", Triangle],
  ["Backend Integration", "/backend-integration", Server],
  ["Deployment History", "/deployments", History],
  ["Settings", "/settings", Settings]
];

export default function Sidebar() {
  const { user } = useApp();

  const initial = (user?.name || "U").charAt(0).toUpperCase();

  return (
    <aside className="sidebar">
      <Link to="/dashboard" className="brand">
        <i><Code2 size={20} /></i>
        <b>Code Architect</b>
      </Link>

      <nav>
        {items.map(([label, path, Icon]) => (
          <NavLink
            key={path}
            to={path}
            className={({ isActive }) =>
              isActive ? "nav-link active" : "nav-link"
            }
          >
            <Icon size={17} />
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>

      <div className="sidebar-bottom">
        <div className="sidebar-art">
          <div className="art-laptop">
            <Code2 size={35} />
          </div>
          <Sparkles className="art-star" />
          <b>
            Build · Test · Deploy<br />
            with <em>AI</em>
          </b>
        </div>

        <div className="profile-button">
          <i>{initial}</i>

          <span>
            <b>{user?.name || "User"}</b>
            <small>{user?.email || "Workspace account"}</small>
          </span>
        </div>
      </div>
    </aside>
  );
}
