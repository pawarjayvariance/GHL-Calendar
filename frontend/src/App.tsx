import React, { Suspense, lazy, useEffect } from 'react';
import { useLocationConfig } from './hooks/useLocationConfig';
import { useLocationId } from './hooks/useLocationId';
import { MissingLocationScreen, LoadingScreen, ErrorScreen } from './components/FallbackScreens';

// Lazy load the booking flows to reduce initial bundle size
const GHLBookingFlow = lazy(() => import('./flows/GHLBookingFlow').then(m => ({ default: m.GHLBookingFlow })));
const NexHealthBookingFlow = lazy(() => import('./flows/NexHealthBookingFlow').then(m => ({ default: m.NexHealthBookingFlow })));

class GlobalErrorBoundary extends React.Component<{children: React.ReactNode}, {hasError: boolean, error: any}> {
  constructor(props: any) { super(props); this.state = { hasError: false, error: null }; }
  static getDerivedStateFromError(error: any) { return { hasError: true, error }; }
  render() {
    if (this.state.hasError) return (
      <div className="p-8 text-center text-red-600 bg-red-50 h-screen flex flex-col items-center justify-center">
        <h1 className="text-2xl font-bold mb-4">React App Crashed</h1>
        <pre className="text-sm text-left bg-white p-4 rounded shadow overflow-auto max-w-full">
          {this.state.error?.toString()}
        </pre>
      </div>
    );
    return this.props.children;
  }
}

function App() {
  // --- PRODUCTION FIX: Clear stale abandoned slots on fresh loads ---
  // Uses localStorage for the redirect flag because sessionStorage gets destroyed
  // when GHL reloads the iframe during an "Open URL" redirect.
  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const isRedirectPending = localStorage.getItem('ghl_redirect_pending') === 'true';
    
    // If we are NOT returning from the GHL form redirect AND no redirect flag is set...
    if (!urlParams.has('booking_completed') && !urlParams.has('email') && !isRedirectPending) {
      localStorage.removeItem('pending_ghl_slot');
      localStorage.removeItem('pending_ghl_timezone');
      localStorage.removeItem('pending_ghl_contact');
    }
    
    // @ts-ignore - Attach to window so you can easily type window.__VERSION__ in console
    window.__VERSION__ = __APP_VERSION__;
  }, []);
  // ----------------------------------------------------------------

  const { locationId, isInitialized } = useLocationId();
  const { config, loading: configLoading, error: configError } = useLocationConfig(locationId);

  if (!isInitialized) return null;
  if (!locationId) return <MissingLocationScreen />;
  if (configLoading) return <LoadingScreen />;
  if (configError || !config) return <ErrorScreen message={configError} />;

  return (
    <GlobalErrorBoundary>
      <div className="bg-[#f9fafb] min-h-screen p-4 md:p-8 font-sans flex items-center justify-center overflow-hidden">
        <div className="w-full transition-all duration-700 ease-[cubic-bezier(0.4,0,0.2,1)] max-w-[780px]">
          <div className="glass-panel bg-white sm:rounded-[24px] shadow-2xl overflow-hidden animate-fade-in relative z-10">
            <Suspense fallback={<LoadingScreen />}>
              {config.availabilityProvider?.toLowerCase() === 'nexhealth' ? (
                <NexHealthBookingFlow locationId={locationId} config={config} />
              ) : (
                <GHLBookingFlow locationId={locationId} config={config} />
              )}
            </Suspense>
          </div>
          
          <div className="fixed top-[-10%] left-[-10%] w-[40%] h-[40%] rounded-full bg-blue-100 blur-[100px] opacity-60 z-0 pointer-events-none"></div>
          <div className="fixed bottom-[-10%] right-[-10%] w-[30%] h-[30%] rounded-full bg-blue-50 blur-[80px] opacity-60 z-0 pointer-events-none"></div>
        </div>
      </div>
    </GlobalErrorBoundary>
  );
}

export default App;
