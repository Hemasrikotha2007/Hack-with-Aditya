import { useEffect, useState } from "react";
import { clearSession, getSessionUser, verifySessionWithServer } from "./services/authService";
import { SignUpScreen } from "./screens/SignUpScreen";
import { LoginScreen } from "./screens/LoginScreen";
import { ForgotPasswordScreen } from "./screens/ForgotPasswordScreen";
import { MainAppScreen } from "./screens/MainAppScreen";

export default function App() {
  const [user, setUser] = useState(() => getSessionUser());
  const [screen, setScreen] = useState(() => (getSessionUser() ? "app" : "login"));
  const [loginPrefill, setLoginPrefill] = useState("");
  const [loginBanner, setLoginBanner] = useState("");

  useEffect(() => {
    let cancelled = false;
    verifySessionWithServer().then((serverUser) => {
      if (cancelled) return;
      if (serverUser) {
        setUser(serverUser);
      } else {
        setUser(null);
        setScreen((prev) => (prev === "app" ? "login" : prev));
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  function handleSignUpSuccess({ email, message }) {
    setLoginPrefill(email);
    setLoginBanner(message);
    setScreen("login");
  }

  function handleLoginSuccess(loggedInUser) {
    setUser(loggedInUser);
    setLoginBanner("");
    setScreen("app");
  }

  function handleResetComplete({ email, message }) {
    setLoginPrefill(email);
    setLoginBanner(message);
    setScreen("login");
  }

  function handleLogout() {
    clearSession();
    setUser(null);
    setLoginBanner("You have been logged out safely.");
    setScreen("login");
  }

  return (
    <div className="phone-shell">
      {screen === "signup" && (
        <SignUpScreen
          onSignUpSuccess={handleSignUpSuccess}
          onGoToLogin={() => {
            setLoginBanner("");
            setScreen("login");
          }}
        />
      )}

      {screen === "login" && (
        <LoginScreen
          initialIdentifier={loginPrefill}
          bannerMessage={loginBanner}
          onLoginSuccess={handleLoginSuccess}
          onGoToSignUp={() => setScreen("signup")}
          onGoToForgotPassword={() => setScreen("forgot")}
        />
      )}

      {screen === "forgot" && (
        <ForgotPasswordScreen
          onResetComplete={handleResetComplete}
          onBackToLogin={() => setScreen("login")}
        />
      )}

      {screen === "app" && user && (
        <MainAppScreen
          user={user}
          onUserUpdate={setUser}
          onLogout={handleLogout}
        />
      )}
    </div>
  );
}
