
import React, { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  Bell,
  ChevronDown,
  LogOut,
  User,
  Check,
  CheckCheck,
  X,
  Clock,
  LifeBuoy
} from "lucide-react";

import Sidebar from "./Sidebar";
import GlobalSearch from "../components/GlobalSearch";
import { LimitNotice } from "../components/AiLimitDialog";
import { useApp } from "../context/AppContext";
import { notificationApi } from "../services/api";

export default function AppLayout({ children }) {
  const { user, logout } = useApp();
  const location = useLocation();
  const navigate = useNavigate();

  const [profileOpen, setProfileOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [logoutDialogOpen, setLogoutDialogOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [loadingNotifications, setLoadingNotifications] = useState(false);

  const profileRef = useRef(null);
  const notificationRef = useRef(null);

  const unreadCount = notifications.filter(
    item => !item.read
  ).length;

  const loadNotifications = async () => {
    if (!localStorage.getItem("ca_token")) return;

    try {
      setLoadingNotifications(true);

      const response = await notificationApi.list();
      const result = response?.data?.data ?? response?.data;

      setNotifications(Array.isArray(result) ? result : []);
    } catch (error) {
      console.error("Unable to load notifications:", error);
    } finally {
      setLoadingNotifications(false);
    }
  };

  useEffect(() => {
    loadNotifications();

    const interval = window.setInterval(
      loadNotifications,
      20000
    );

    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    function handleOutsideClick(event) {
      if (
        profileRef.current &&
        !profileRef.current.contains(event.target)
      ) {
        setProfileOpen(false);
      }

      if (
        notificationRef.current &&
        !notificationRef.current.contains(event.target)
      ) {
        setNotificationsOpen(false);
      }
    }

    document.addEventListener("mousedown", handleOutsideClick);

    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
    };
  }, []);

  const handleLogout = () => {
    setProfileOpen(false);
    setLogoutDialogOpen(true);
  };

  const confirmLogout = () => {
    setLogoutDialogOpen(false);
    logout();
    navigate("/login", { replace: true });
  };

  const markAsRead = async (id) => {
    try {
      await notificationApi.markRead(id);

      setNotifications(previous =>
        previous.map(item =>
          item.id === id ? { ...item, read: true } : item
        )
      );
    } catch (error) {
      console.error("Unable to mark notification as read:", error);
    }
  };

  const markAllAsRead = async () => {
    try {
      await notificationApi.markAllRead();

      setNotifications(previous =>
        previous.map(item => ({ ...item, read: true }))
      );
    } catch (error) {
      console.error("Unable to mark all notifications as read:", error);
    }
  };

  const formatTime = (value) => {
    if (!value) return "";

    const date = new Date(value);

    return date.toLocaleString([], {
      dateStyle: "medium",
      timeStyle: "short"
    });
  };

  return (
    <div className="app-shell">
      <Sidebar />

      <main className="main-area">
        <header className="topbar">

          <div className="crumb">
            Workspace
            <span>/</span>
            <b>
              {location.pathname.split("/")[1]
                ?.replaceAll("-", " ") || "Dashboard"}
            </b>
          </div>

          <GlobalSearch />

          <div className="top-actions">

            {/* Notifications */}
            <div className="header-dropdown" ref={notificationRef}>
              <button
                className="icon-button"
                onClick={() => {
                  setNotificationsOpen(value => !value);
                  setProfileOpen(false);

                  if (!notificationsOpen) {
                    loadNotifications();
                  }
                }}
                aria-label="Notifications"
              >
                <Bell size={18} />

                {unreadCount > 0 && (
                  <span className="notification-count">
                    {unreadCount > 99 ? "99+" : unreadCount}
                  </span>
                )}
              </button>

              {notificationsOpen && (
                <div className="header-dropdown-panel notification-panel">

                  <div className="dropdown-heading">
                    <div>
                      <h3>Notifications</h3>
                      <small>
                        {unreadCount} unread activity logs
                      </small>
                    </div>

                    <button
                      className="dropdown-close"
                      onClick={() => setNotificationsOpen(false)}
                    >
                      <X size={16} />
                    </button>
                  </div>

                  {unreadCount > 0 && (
                    <button
                      className="mark-all-button"
                      onClick={markAllAsRead}
                    >
                      <CheckCheck size={14} />
                      Mark all as read
                    </button>
                  )}

                  <div className="notification-list">
                    {loadingNotifications && notifications.length === 0 ? (
                      <p className="notification-empty">
                        Loading activity...
                      </p>
                    ) : notifications.length === 0 ? (
                      <div className="notification-empty">
                        <Bell size={25} />
                        <b>No activity yet</b>
                        <small>
                          Project activity and system events will appear here.
                        </small>
                      </div>
                    ) : (
                      notifications.map(item => (
                        <div
                          key={item.id}
                          className={`notification-item ${
                            item.read ? "" : "unread"
                          }`}
                        >
                          <div className="notification-icon">
                            <Clock size={16} />
                          </div>

                          <div className="notification-content">
                            <b>{item.title}</b>

                            <p>{item.message}</p>

                            {item.projectName && (
                              <small>
                                Project: {item.projectName}
                              </small>
                            )}

                            <time>{formatTime(item.createdAt)}</time>
                          </div>

                          {!item.read && (
                            <button
                              className="notification-read-button"
                              title="Mark as read"
                              onClick={() => markAsRead(item.id)}
                            >
                              <Check size={15} />
                            </button>
                          )}
                        </div>
                      ))
                    )}
                  </div>

                  <button
                    className="notification-refresh"
                    onClick={loadNotifications}
                  >
                    Refresh activity
                  </button>
                </div>
              )}
            </div>

            {/* Profile */}
            <div className="header-dropdown" ref={profileRef}>
              <button
                className="user-menu"
                onClick={() => {
                  setProfileOpen(value => !value);
                  setNotificationsOpen(false);
                }}
              >
                <i>
                  {(user?.name || "U").charAt(0).toUpperCase()}
                </i>

                <span>{user?.name || "User"}</span>
                <ChevronDown size={14} />
              </button>

              {profileOpen && (
                <div className="header-dropdown-panel profile-dropdown">

                  <div className="profile-dropdown-user">
                    <i>
                      {(user?.name || "U").charAt(0).toUpperCase()}
                    </i>

                    <div>
                      <b>{user?.name || "User"}</b>
                      <small>{user?.email || "Workspace account"}</small>
                    </div>
                  </div>

                  <div className="dropdown-divider" />

                  {/* Account Settings */}
                  <button
                    onClick={() => {
                      setProfileOpen(false);
                      navigate("/settings");
                    }}
                  >
                    <User size={16} />
                    Account Settings
                  </button>

                  <button
                    onClick={() => {
                      setProfileOpen(false);
                      navigate("/help");
                    }}
                  >
                    <LifeBuoy size={16} />
                    Help & Support
                  </button>

                  <div className="dropdown-divider" />

                  {/* Logout */}
                  <button
                    className="logout-dropdown-button"
                    onClick={handleLogout}
                  >
                    <LogOut size={16} />
                    Logout
                  </button>
                </div>
              )}
            </div>

          </div>
        </header>

        <LimitNotice />

        <div className="page-content">
          {children}
        </div>
      </main>

      {/* Custom Logout Confirmation Dialog */}
      {logoutDialogOpen && (
        <div
          className="logout-modal-overlay"
          onClick={() => setLogoutDialogOpen(false)}
        >
          <div
            className="logout-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="logout-title"
            onClick={event => event.stopPropagation()}
          >
            <div className="logout-modal-icon">
              <LogOut size={25} />
            </div>

            <h2 id="logout-title">Confirm Logout</h2>

            <p>
              Are you sure you want to log out of Code Architect?
            </p>

            <div className="logout-modal-actions">
              <button
                className="cancel-logout"
                onClick={() => setLogoutDialogOpen(false)}
              >
                Cancel
              </button>

              <button
                className="confirm-logout"
                onClick={confirmLogout}
              >
                Yes, Logout
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
