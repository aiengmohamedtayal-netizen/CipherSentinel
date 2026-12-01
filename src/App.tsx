/**
 * CipherSentinel — AI-Assisted Secure Message Protection Workbench
 * Frontend Application Root
 */

import React, { Suspense, lazy } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ThemeProvider } from './context/ThemeContext';
import { SessionProvider, useSessionActivity } from './context/SessionContext';
import { LanguageProvider } from './context/LanguageContext';
import { Navbar } from './components/Navbar';
import { SECURITY_METADATA } from './data/reportData';
import { useLanguage } from './context/LanguageContext';

function lazyPage<T extends React.ComponentType>(
  loader: () => Promise<Record<string, T>>,
  exportName: string
) {
  return lazy(async () => ({ default: (await loader())[exportName] }));
}

// Keep the initial bundle small; each workspace is only requested on navigation.
const DashboardPage = lazyPage(() => import('./components/dashboard/DashboardPage'), 'DashboardPage');
const CryptoLabPage = lazyPage(() => import('./components/crypto/CryptoLabPage'), 'CryptoLabPage');
const HybridEncryptionPage = lazyPage(() => import('./components/crypto/HybridEncryptionPage'), 'HybridEncryptionPage');
const PhishingDetectionPage = lazyPage(() => import('./components/ai/PhishingDetectionPage'), 'PhishingDetectionPage');
const HashIntegrityPage = lazyPage(() => import('./components/integrity/HashIntegrityPage'), 'HashIntegrityPage');
const SecureVaultPage = lazyPage(() => import('./components/vault/SecureVaultPage'), 'SecureVaultPage');
const KeyManagerPage = lazyPage(() => import('./components/keys/KeyManagerPage'), 'KeyManagerPage');
const TestingCenterPage = lazyPage(() => import('./components/testing/TestingCenterPage'), 'TestingCenterPage');

function WorkspaceFallback() {
  return (
    <div className="flex items-center justify-center min-h-[40vh]">
      <div className="animate-spin rounded-full h-10 w-10 border-4 border-[#4A7C59] border-t-transparent" />
    </div>
  );
}

function MainWorkbench() {
  const { activeTab } = useSessionActivity();
  const { t } = useLanguage();

  return (
    <div className="min-h-screen bg-[#FBF9F5] dark:bg-[#131D12] text-[#243324] dark:text-[#F4EFE6] font-sans antialiased selection:bg-[#E8DCC4] dark:selection:bg-[#384F35] selection:text-[#1F2B1D] dark:selection:text-[#F4EFE6] transition-colors duration-400 flex flex-col justify-between">
      {/* Top Persistent Workbench Navigation Toolbar */}
      <Navbar />

      {/* Main Dynamic View Content */}
      <main className="flex-1 w-full px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
        <AnimatePresence mode="wait">
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: 0.25, ease: 'easeInOut' }}
            className="w-full"
          >
            <Suspense fallback={<WorkspaceFallback />}>
              {activeTab === 'dashboard' && <DashboardPage />}
              {activeTab === 'crypto-lab' && <CryptoLabPage />}
              {activeTab === 'hybrid' && <HybridEncryptionPage />}
              {activeTab === 'phishing' && <PhishingDetectionPage />}
              {activeTab === 'integrity' && <HashIntegrityPage />}
              {activeTab === 'vault' && <SecureVaultPage />}
              {activeTab === 'keys' && <KeyManagerPage />}
              {activeTab === 'testing' && <TestingCenterPage />}
            </Suspense>
          </motion.div>
        </AnimatePresence>
      </main>

      {/* Footer */}
      <footer className="border-t border-[#243324]/10 dark:border-white/10 py-6 px-4 sm:px-8 text-center text-xs font-mono text-[#657351] dark:text-[#A3B59E] bg-[#F5F2EB]/50 dark:bg-[#10190F]/50">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
          <span dir="auto">CipherSentinel v1.0 • {t(SECURITY_METADATA.courseReference)}</span>
          <span dir="ltr"><bdi>{SECURITY_METADATA.standardsReference}</bdi></span>
        </div>
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <LanguageProvider>
        <SessionProvider>
          <MainWorkbench />
        </SessionProvider>
      </LanguageProvider>
    </ThemeProvider>
  );
}
