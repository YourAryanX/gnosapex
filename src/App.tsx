import { useEffect } from 'react';
import { LibraryShelf } from './components/library/LibraryShelf';
import { ReaderShell } from './components/reader/ReaderShell';
import { paperSound } from './core/audio/paperSoundEngine';
import { listBooks } from './core/storage/libraryDb';
import { useReaderStore } from './store/useReaderStore';
import { useThemeStore } from './store/useThemeStore';

export function App() {
  const { activeBook, setBooks } = useReaderStore();
  const { uiSkin, paperPreset, scanFilters, ambientMode } = useThemeStore();

  // Load saved library from IndexedDB on startup
  useEffect(() => {
    void listBooks().then(setBooks);
  }, [setBooks]);

  // Apply dual UI skin & paper substrate tokens onto document root
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-skin', uiSkin);
    root.setAttribute('data-paper', paperPreset);
    root.style.setProperty('--grain-opacity', String(scanFilters.grainOpacity));
  }, [uiSkin, paperPreset, scanFilters.grainOpacity]);

  // Sync procedural ambient audio mode
  useEffect(() => {
    paperSound.setAmbient(ambientMode);
  }, [ambientMode]);

  return (
    <div
      className="relative h-full w-full overflow-hidden transition-colors duration-300"
      style={{
        backgroundColor: 'var(--paper-bg)',
        color: 'var(--paper-ink)',
      }}
    >
      {/* Active View */}
      <div className="relative z-10 h-full w-full">
        {activeBook ? <ReaderShell /> : <LibraryShelf />}
      </div>

      {/* Physical cotton-paper fiber grain & soft pulp mottle composited over reading sheets */}
      <div aria-hidden="true" className="paper-grain-overlay fixed inset-0 z-30" />

      {/* Warm Amber Low-Blue-Light Overlay */}
      {scanFilters.warmthOverlay > 0 && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-50"
          style={{
            backgroundColor: `rgba(255, 180, 95, ${scanFilters.warmthOverlay * 0.42})`,
            mixBlendMode: 'multiply',
            transform: 'translateZ(0)',
            WebkitTransform: 'translateZ(0)',
          }}
        />
      )}
    </div>
  );
}

export default App;
