export function MissingLocationScreen() {
  return (
    <div className="bg-[#f9fafb] min-h-screen p-4 md:p-8 flex items-center justify-center font-sans">
       <div className="bg-white p-8 rounded-[24px] shadow-2xl text-center max-w-md w-full">
         <div className="text-4xl mb-4">📅</div>
         <h2 className="text-xl font-bold text-gray-900 mb-2">Booking Page Not Found</h2>
         <p className="text-gray-600 mb-4">It looks like this booking link is incomplete. Please use the link provided by your clinic to schedule an appointment.</p>
         <div className="bg-gray-50 rounded-lg p-4 text-sm text-gray-500 break-all text-left border border-gray-100">
           <span className="font-semibold text-gray-700 block mb-1">Example Format:</span>
           {window.location.origin}/{"{LocationId}"}
         </div>
       </div>
    </div>
  );
}

export function LoadingScreen() {
  return (
    <div className="bg-[#f9fafb] min-h-screen p-4 md:p-8 flex items-center justify-center font-sans">
      <div className="animate-pulse flex flex-col items-center">
        <div className="h-12 w-12 bg-gray-200 rounded-full mb-4"></div>
        <div className="h-4 w-32 bg-gray-200 rounded"></div>
      </div>
    </div>
  );
}

export function ErrorScreen({ message }: { message?: string }) {
  return (
    <div className="bg-[#f9fafb] min-h-screen p-4 md:p-8 flex items-center justify-center font-sans">
       <div className="bg-white p-8 rounded-[24px] shadow-2xl text-center max-w-md w-full">
         <div className="text-4xl mb-4">⚠️</div>
         <h2 className="text-xl font-bold text-gray-900 mb-2">Configuration Error</h2>
         <p className="text-gray-600 mb-4">{message || 'Failed to load configuration.'}</p>
       </div>
    </div>
  );
}
