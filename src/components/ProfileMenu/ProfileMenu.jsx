import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";

import "./ProfileMenu.css";
import ProfileStorageBar from "../ProfileStorageBar/ProfileStorageBar";
import { useUser } from "../../context/UserContext";

const BASE_URL = import.meta.env.VITE_BASE_URL;

const ProfileMenu = () => {
  const [isOpen, setIsOpen] = useState(false);
  const { user, setUser, isLoading, refreshUser } = useUser();

  const menuRef = useRef(null);
  const navigate = useNavigate();

  useEffect(() => {
    if (isOpen) {
      refreshUser();
    }
  }, [isOpen, refreshUser]);

  useEffect(() => {
    function handleClickOutside(e) {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  function handleLogin() {
    setIsOpen(false);
    navigate("/login");
  }

  async function handleLogout() {
    try {
      const res = await fetch(`${BASE_URL}/user/logout`, {
        method: "POST",
        credentials: "include",
      });
      if (!res.ok) return console.error("Logout failed");

      setUser(null);
      setIsOpen(false);
      navigate("/login");
    } catch (err) {
      console.error("Logout failed:", err);
    }
  }

  async function handleAllLogout() {
    try {
      const res = await fetch(`${BASE_URL}/user/logoutAll`, {
        method: "POST",
        credentials: "include",
      });
      if (!res.ok) return console.error("Logouts failed");

      setUser(null);
      setIsOpen(false);
      navigate("/login");
    } catch (err) {
      console.error("Logouts failed:", err);
    }
  }

  const getInitial = () =>
    !user?.name ? "?" : user.name.charAt(0).toUpperCase();

  return (
    <div className="profile-menu" ref={menuRef}>
      <button
        type="button"
        className={`profile-menu__trigger ${isOpen ? "profile-menu__trigger--active" : ""}`}
        onClick={() => setIsOpen((prev) => !prev)}
        aria-label="Open profile menu"
        aria-expanded={isOpen}
      >
        <span className="profile-menu__avatar">
          {isLoading ? "..." : getInitial()}
        </span>
      </button>

      {isOpen && (
        <div className="profile-menu__dropdown">
          {user ? (
            <>
              <div className="profile-menu__user">
                <div className="profile-menu__large-avatar">{getInitial()}</div>
                <div className="profile-menu__user-info">
                  <p className="profile-menu__name">{user.name}</p>
                  <p className="profile-menu__email">{user.email}</p>
                </div>
              </div>

              <ProfileStorageBar
                usedBytes={user.sizeUsed}
                totalBytes={import.meta.env.VITE_STORAGE_MAX_SIZE * 1024 ** 3}
              />
              <div className="profile-menu__divider" />
              <button
                type="button"
                className="profile-menu__action profile-menu__action--logout"
                onClick={handleLogout}
              >
                <span>↪</span>
                Log out
              </button>
              <button
                type="button"
                className="profile-menu__action profile-menu__action--logout"
                onClick={handleAllLogout}
              >
                <span>↪</span>
                Log out from all
              </button>
            </>
          ) : (
            <>
              <div className="profile-menu__guest">
                <div className="profile-menu__large-avatar">?</div>
                <div>
                  <p className="profile-menu__name">Not logged in</p>
                  <p className="profile-menu__email">Log in to your account</p>
                </div>
              </div>
              <div className="profile-menu__divider" />
              <button
                type="button"
                className="profile-menu__action"
                onClick={handleLogin}
              >
                <span>→</span>
                Log in
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
};

export default ProfileMenu;
