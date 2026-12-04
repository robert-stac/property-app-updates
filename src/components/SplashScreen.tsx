import React from 'react';

const SplashScreen: React.FC = () => {
  return (
    <div className="fixed inset-0 flex flex-col items-center justify-center bg-blue-900 z-[9999]">
      {/* Animated Logo Container */}
      <div className="relative flex flex-col items-center animate-pulse">
        <div className="w-20 h-20 bg-white rounded-2xl p-2 flex items-center justify-center shadow-2xl mb-6 overflow-hidden">
          <img
            src="/ozer-logo.png"
            alt="Ozer Logo"
            className="w-full h-full object-contain"
          />
        </div>
        
        <div className="text-center">
          <h1 className="text-2xl font-bold text-white tracking-tight uppercase">
            Property Management
          </h1>
          <p className="text-blue-300 text-sm font-medium tracking-[0.3em] uppercase mt-1">
            System
          </p>
        </div>
      </div>

      {/* Loading Bar */}
      <div className="mt-12 w-48 h-1 bg-blue-800 rounded-full overflow-hidden">
        <div className="h-full bg-blue-400 animate-loading-bar origin-left"></div>
      </div>
      
      <p className="mt-4 text-blue-200/50 text-[10px] font-bold uppercase tracking-widest">
        Securing Session...
      </p>

      {/* Custom CSS for the bar animation if not in your tailwind config */}
      <style>{`
        @keyframes loading-bar {
          0% { transform: scaleX(0); }
          50% { transform: scaleX(0.7); }
          100% { transform: scaleX(1); }
        }
        .animate-loading-bar {
          animation: loading-bar 1.5s infinite ease-in-out;
        }
      `}</style>
    </div>
  );
};

export default SplashScreen;