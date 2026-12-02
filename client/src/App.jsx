import { Component, useEffect } from "react";
import { BrowserRouter, Link, Route, Routes, useLocation } from "react-router-dom";
import { ThemeProvider } from "@/context/ThemeContext";
import { AuthProvider } from "@/context/AuthContext";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import AbstractBackground from "@/components/AbstractBackground";
import { LenisSmoothScroll, PageTransition, ScrollProgressBar } from "@/components/MotionPrimitives";
import HomePage from "@/pages/HomePage";
import ResultsPage from "@/pages/ResultsPage";
import ProductPage from "@/pages/ProductPage";
import ProfilePage from "@/pages/ProfilePage";
import SavedPage from "@/pages/SavedPage";
import { ForgotPasswordPage, LoginPage, ResetPasswordPage, SignupPage } from "@/pages/AuthPages";
import AddProductPage from "@/pages/AddProductPage";
import AdminPage from "@/pages/AdminPage";
import InventoryPage from "@/pages/InventoryPage";

class RouteErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidUpdate(prevProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false });
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <main>
          <section className="product-page">
            <div className="page-container" style={{ textAlign: "center", padding: "64px 16px" }}>
              <h1>Something went wrong</h1>
              <p className="status-message error" role="alert">
                Unable to display this page. Please return home and try again.
              </p>
              <Link to="/" className="btn-primary" onClick={() => this.setState({ hasError: false })}>
                Return Home
              </Link>
            </div>
          </section>
        </main>
      );
    }
    return this.props.children;
  }
}

function NotFoundPage() {
  useEffect(() => {
    document.title = "Page not found — NutriSearch";
  }, []);
  return (
    <main>
      <section className="product-page">
        <div className="page-container" style={{ textAlign: "center", padding: "64px 16px" }}>
          <h1>Page not found</h1>
          <p className="status-message">The page you are looking for does not exist.</p>
          <Link to="/" className="btn-primary">Return Home</Link>
        </div>
      </section>
    </main>
  );
}

function AnimatedRoutes() {
  const location = useLocation();

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname, location.search]);

  return (
    <RouteErrorBoundary resetKey={location.pathname + location.search}>
      <PageTransition key={location.pathname}>
        <Routes location={location}>
          <Route path="/" element={<HomePage />} />
          <Route path="/index.html" element={<HomePage />} />
          <Route path="/results" element={<ResultsPage />} />
          <Route path="/results.html" element={<ResultsPage />} />
          <Route path="/product" element={<ProductPage />} />
          <Route path="/product.html" element={<ProductPage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/profile.html" element={<ProfilePage />} />
          <Route path="/saved" element={<SavedPage />} />
          <Route path="/saved.html" element={<SavedPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/login.html" element={<LoginPage />} />
          <Route path="/signup" element={<SignupPage />} />
          <Route path="/signup.html" element={<SignupPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/forgot-password.html" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/reset-password.html" element={<ResetPasswordPage />} />
          <Route path="/add-product" element={<AddProductPage />} />
          <Route path="/add-product.html" element={<AddProductPage />} />
          <Route path="/admin" element={<AdminPage />} />
          <Route path="/admin.html" element={<AdminPage />} />
          <Route path="/inventory" element={<InventoryPage />} />
          <Route path="/inventory.html" element={<InventoryPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </PageTransition>
    </RouteErrorBoundary>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <BrowserRouter>
          <AbstractBackground />
          <LenisSmoothScroll />
          <ScrollProgressBar />
          <Navbar />
          <AnimatedRoutes />
          <Footer />
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  );
}
