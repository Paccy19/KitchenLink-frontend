import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import App from './App';
import './index.css';

import { ThemeProvider } from './context/ThemeContext';
import { LanguageProvider } from './i18n/LanguageContext';
import { AuthProvider } from './context/AuthContext';
import { LocationProvider } from './context/LocationContext';
import { CartProvider } from './context/CartContext';
import { OrderProvider } from './context/OrderContext';
import { WishlistProvider } from './context/WishlistContext';
import { VendorProvider } from './context/VendorContext';
import { DriverProvider } from './context/DriverContext';
import { AdminProvider } from './context/AdminContext';
import { IdentityProvider } from './context/IdentityContext';
import { NotificationProvider } from './context/NotificationContext';
import { ToastProvider } from './components/common/Toast';
import ErrorBoundary from './components/common/ErrorBoundary';
import { onDataChanged } from './api/liveUpdates';
import { restoreSessions } from './api/authSession';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: true,
      staleTime: 30_000,
      // Admin screens follow other people's changes while they are open.
      refetchInterval: (query) => (query.queryKey[0] === 'admin' ? 10_000 : false),
    },
  },
});

// After any action anywhere in the app, reload every query on screen.
onDataChanged(() => {
  queryClient.invalidateQueries({ refetchType: 'active' });
});

const render = () => ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ErrorBoundary>
      <LanguageProvider>
      <ThemeProvider>
        <ToastProvider>
        <QueryClientProvider client={queryClient}>
          <BrowserRouter>
            <AuthProvider>
              <LocationProvider>
                <CartProvider>
                  <WishlistProvider>
                    <OrderProvider>
                      <NotificationProvider>
                        <VendorProvider>
                          <DriverProvider>
                            <AdminProvider>
                              <IdentityProvider>
                                <App />
                              </IdentityProvider>
                            </AdminProvider>
                          </DriverProvider>
                        </VendorProvider>
                      </NotificationProvider>
                    </OrderProvider>
                  </WishlistProvider>
                </CartProvider>
              </LocationProvider>
            </AuthProvider>
          </BrowserRouter>
        </QueryClientProvider>
        </ToastProvider>
      </ThemeProvider>
      </LanguageProvider>
    </ErrorBoundary>
  </React.StrictMode>,
);

// Demo mode (`npm run demo`): API calls are answered with built-in demo data.
// The demo code is only loaded, and only bundled, when it is switched on.
// A trusted device is signed in again from its session cookie before
// anything shows, so every screen starts knowing who is signed in (no code,
// no flash of the sign-in page). Guests skip this: no request is made.
const start = () => restoreSessions().finally(render);

if (import.meta.env.VITE_DEMO_MODE === 'true') {
  import('./demo').then(({ installDemoMode }) => {
    installDemoMode();
    start();
  });
} else {
  start();
}
