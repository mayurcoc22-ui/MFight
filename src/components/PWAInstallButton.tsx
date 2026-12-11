import { Download, Smartphone, WifiOff, X } from 'lucide-react';
import { useState } from 'react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton({ compact = false }: { compact?: boolean }) {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowGuide(true);
    }
  };

  const label = isInstallable
    ? compact
      ? 'Install'
      : 'Install Android App'
    : isIOS
      ? 'Add to Home'
      : isAndroid
        ? 'Install on Android'
        : compact
          ? 'Android App'
          : 'Install for Android';

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className="pointer-events-auto flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#fbbf24] hover:text-white bg-[#17161e]/95 hover:bg-[#23202c] border border-[#fbbf24]/35 rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#fbbf24]"
      >
        {isInstallable ? (
          <Download className="w-3.5 h-3.5 shrink-0" />
        ) : (
          <Smartphone className="w-3.5 h-3.5 shrink-0" />
        )}
        <span>{label}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#090a0e]/85 p-4 pointer-events-auto"
          role="dialog"
          aria-modal="true"
          aria-label="Install Ashen Blade on mobile"
        >
          <div className="w-full max-w-md bg-[#13151e] border border-[#f5efe6]/20 rounded-md p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4 border-b border-[#f5efe6]/10 pb-3">
              <div>
                <h3 className="font-display text-2xl font-extrabold italic tracking-wide text-white">
                  INSTALL ASHEN BLADE
                </h3>
                <p className="text-xs text-[#f5efe6]/65 mt-0.5">
                  Play fullscreen offline with native Android touch controls
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="p-1.5 text-[#f5efe6]/65 hover:text-white rounded cursor-pointer"
                aria-label="Close install guide"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="mt-4 space-y-2.5 text-sm text-[#f5efe6]/85 list-decimal list-inside">
                <li>
                  Open this game in <strong>Safari</strong> on your iPhone or iPad.
                </li>
                <li>
                  Tap the <strong>Share</strong> icon in the bottom toolbar.
                </li>
                <li>
                  Scroll down and tap <strong>Add to Home Screen</strong>.
                </li>
              </ol>
            ) : (
              <ol className="mt-4 space-y-2.5 text-sm text-[#f5efe6]/85 list-decimal list-inside">
                <li>
                  Open the shared app URL in <strong>Chrome on Android</strong>.
                </li>
                <li>
                  Tap the <strong>⋮ Menu</strong> button in the top-right corner of Chrome.
                </li>
                <li>
                  Tap <strong>Install app</strong> (or <strong>Add to Home screen</strong>) to
                  launch fullscreen in landscape mode with offline support.
                </li>
              </ol>
            )}

            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="px-5 py-2 text-xs font-bold text-white bg-[#e63946] hover:bg-[#f24653] rounded transition-colors cursor-pointer"
              >
                Got It
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="fixed bottom-3 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 px-3 py-1.5 bg-[#1b1714]/95 border border-[#f59e0b]/45 rounded text-xs font-medium text-[#fde68a] pointer-events-none">
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Offline Mode · Playing from local cache</span>
    </div>
  );
}
