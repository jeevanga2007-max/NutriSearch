import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { useTheme } from "@/context/ThemeContext";
import { useAuth } from "@/context/AuthContext";

export default function Navbar() {
  const { theme, toggleTheme } = useTheme();
  const { user, authError, refreshUser, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 18);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const path = location.pathname;
  const isHome = path === "/" || path === "/index.html";
  const isSaved = path === "/saved" || path === "/saved.html";
  const isProfile = path === "/profile" || path === "/profile.html";
  const isAdmin = path === "/admin" || path === "/admin.html";
  const isAuth = ["/login", "/login.html", "/signup", "/signup.html"].includes(path);
  const isDark = theme === "dark";

  async function handleLogout(e) {
    e.preventDefault();
    await logout();
    navigate("/");
  }

  return (
    <header className={`navbar${scrolled ? " scrolled" : ""}`}>
      <Link to="/" className="logo">
        <span>NutriSearch</span>
      </Link>

      <nav className="nav-links">
        <Link to="/" className={`nav-link-item${isHome ? " active" : ""}`}>
          Home
          {isHome && <motion.span className="nav-active-bar" layoutId="nav-active-bar" />}
        </Link>

        <Link to="/saved.html" className={`nav-link-item${isSaved ? " active" : ""}`}>
          Saved
          {isSaved && <motion.span className="nav-active-bar" layoutId="nav-active-bar" />}
        </Link>

        {user?.isAdmin && (
          <Link to="/admin.html" className={`admin-nav-link nav-link-item${isAdmin ? " active" : ""}`}>
            Admin
            {isAdmin && <motion.span className="nav-active-bar" layoutId="nav-active-bar" />}
          </Link>
        )}

        <button
          type="button"
          className="theme-toggle"
          onClick={toggleTheme}
          aria-pressed={isDark}
          aria-label={isDark ? "Switch to light theme" : "Switch to dark theme"}
        >
          {isDark ? "☀️ Light" : "🌙 Dark"}
        </button>

        {user ? (
          isProfile ? (
            <a href="#logout" className="login-btn" onClick={handleLogout}>
              Log out
            </a>
          ) : (
            <Link to="/profile.html" className="login-btn">
              {user.name.split(" ")[0]}
            </Link>
          )
        ) : authError ? (
          <button
            type="button"
            className="login-btn"
            onClick={() => refreshUser()}
            title={authError}
          >
            Retry session
          </button>
        ) : (
          <Link to="/login.html" className={`login-btn${isAuth ? " active" : ""}`}>
            Log in
          </Link>
        )}
      </nav>
    </header>
  );
}
