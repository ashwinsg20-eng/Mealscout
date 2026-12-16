import { lazy, Suspense } from 'react';
import { Routes, Route } from 'react-router-dom';
import MainLayout from './layouts/MainLayout.jsx';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import { Spinner } from './components/ui.jsx';
import Home from './pages/Home.jsx';

// Route-level code splitting
const SearchResults = lazy(() => import('./pages/SearchResults.jsx'));
const Compare = lazy(() => import('./pages/Compare.jsx'));
const RestaurantDetail = lazy(() => import('./pages/RestaurantDetail.jsx'));
const Deals = lazy(() => import('./pages/Deals.jsx'));
const RecipeDetail = lazy(() => import('./pages/RecipeDetail.jsx'));
const Assistant = lazy(() => import('./pages/Assistant.jsx'));
const Cart = lazy(() => import('./pages/Cart.jsx'));
const BillScanner = lazy(() => import('./pages/BillScanner.jsx'));
const PriceHistory = lazy(() => import('./pages/PriceHistory.jsx'));
const LinkResolve = lazy(() => import('./pages/LinkResolve.jsx'));
const Dashboard = lazy(() => import('./pages/Dashboard.jsx'));
const MealLens = lazy(() => import('./pages/MealLens.jsx'));
const Profile = lazy(() => import('./pages/Profile.jsx'));
const Admin = lazy(() => import('./pages/Admin.jsx'));
const Auth = lazy(() => import('./pages/Auth.jsx'));
const Static = lazy(() => import('./pages/Static.jsx'));
const Credits = lazy(() => import('./pages/Credits.jsx'));
const GroupPlanner = lazy(() => import('./pages/GroupPlanner.jsx'));
const GroupSession = lazy(() => import('./pages/GroupSession.jsx'));
const GroupJoin = lazy(() => import('./pages/GroupSession.jsx').then((m) => ({ default: m.GroupJoin })));

export default function App() {
  return (
    <Suspense fallback={<Spinner />}>
      <Routes>
        <Route element={<MainLayout />}>
          <Route index element={<Home />} />
          <Route path="search" element={<SearchResults />} />
          <Route path="compare/:dishId" element={<Compare />} />
          <Route path="restaurant/:id" element={<RestaurantDetail />} />
          <Route path="deals" element={<Deals />} />
          <Route path="recipes/:key" element={<RecipeDetail />} />
          <Route path="group-planner" element={<GroupPlanner />} />
          <Route path="group/join" element={<ProtectedRoute><GroupJoin /></ProtectedRoute>} />
          <Route path="group/:id" element={<ProtectedRoute><GroupSession /></ProtectedRoute>} />
          <Route path="assistant" element={<Assistant />} />
          <Route path="cart" element={<BillScanner />} />
          <Route path="cart/items" element={<Cart />} />
          <Route path="history/:listingId" element={<PriceHistory />} />
          <Route path="link" element={<LinkResolve />} />
          <Route path="share" element={<LinkResolve />} />
          <Route path="dashboard" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
          <Route path="meal-lens" element={<ProtectedRoute><MealLens /></ProtectedRoute>} />
          <Route path="profile" element={<ProtectedRoute><Profile /></ProtectedRoute>} />
          <Route path="admin" element={<ProtectedRoute role="admin"><Admin /></ProtectedRoute>} />
          <Route path="login" element={<Auth mode="login" />} />
          <Route path="register" element={<Auth mode="register" />} />
          <Route path="forgot-password" element={<Auth mode="forgot" />} />
          <Route path="reset-password" element={<Auth mode="reset" />} />
          <Route path="verify-email" element={<Auth mode="verify" />} />
          <Route path="extension" element={<Static page="extension" />} />
          <Route path="about" element={<Static page="about" />} />
          <Route path="faq" element={<Static page="faq" />} />
          <Route path="credits" element={<Credits />} />
          <Route path="privacy" element={<Static page="privacy" />} />
          <Route path="terms" element={<Static page="terms" />} />
          <Route path="disclaimer" element={<Static page="disclaimer" />} />
          <Route path="contact" element={<Static page="contact" />} />
          <Route path="*" element={<Static page="404" />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
