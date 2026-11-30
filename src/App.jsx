import { BrowserRouter, Route, Routes, useLocation } from "react-router-dom";
import { AnimatePresence } from "framer-motion";
import { ThemeProvider } from "@/context/ThemeContext";
import { AuthProvider } from "@/context/AuthContext";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { LenisSmoothScroll, PageTransition, ScrollProgressBar } from "@/components/MotionPrimitives";
import HomePage from "@/pages/HomePage";
import ResultsPage from "@/pages/ResultsPage";
import ProductPage from "@/pages/ProductPage";
import ProfilePage from "@/pages/ProfilePage";
import { ForgotPasswordPage, LoginPage, ResetPasswordPage, SignupPage } from "@/pages/AuthPages";
import AddProductPage from "@/pages/AddProductPage";
import AdminPage from "@/pages/AdminPage";
import InventoryPage from "@/pages/InventoryPage";

function AnimatedRoutes() {
  const location = useLocation();
  return (
    <AnimatePresence mode="wait">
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
          <Route path="*" element={<HomePage />} />
        </Routes>
      </PageTransition>
    </AnimatePresence>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <BrowserRouter>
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
