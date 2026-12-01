import { useLanguage } from '../../context/LanguageContext';
import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Hash,
  Copy,
  Check,
  ShieldCheck,
  AlertTriangle,
  RefreshCw,
  Zap,
  Info,
  Download,
  Terminal,
  Activity,
} from 'lucide-react';
import { useSessionActivity } from '../../context/SessionContext';
import { sha256, verifySha256, computeHexHammingDistance } from '../../utils/crypto';

export const HashIntegrityPage: React.FC = () => {
  const { t, formatNumber } = useLanguage();
  const { incrementSessionOps } = useSessionActivity();

  const [inputMessage, setInputMessage] = useState<string>(() => t('The quick brown fox jumps over the lazy dog'));
  const [calculatedDigest, setCalculatedDigest] = useState<string>('');
  const [expectedDigest, setExpectedDigest] = useState<string>('');
  const [verificationResult, setVerificationResult] = useState<{
    tested: boolean;
    matches: boolean;
  } | null>(null);
  const [verificationError, setVerificationError] = useState<string>('');
  const [copied, setCopied] = useState<boolean>(false);

  // Avalanche Effect State
  const [tamperedInput, setTamperedInput] = useState<string>(() => t('The quick brown fox jumps over the lazy dog.'));
  const [tamperedDigest, setTamperedDigest] = useState<string>('');
  const [avalancheStats, setAvalancheStats] = useState<{
    bitsChanged: number;
    totalBits: number;
    percentChanged: number;
  } | null>(null);

  // Keep the displayed digest tied to the current text. The expected digest is
  // deliberately not changed here because it represents an independent reference.
  useEffect(() => {
    let cancelled = false;

    if (!inputMessage) {
      setCalculatedDigest('');
      return undefined;
    }

    void sha256(inputMessage).then((digest) => {
      if (!cancelled) setCalculatedDigest(digest);
    });

    return () => {
      cancelled = true;
    };
  }, [inputMessage]);

  const handleComputeHash = async () => {
    if (!inputMessage) return;
    const digest = await sha256(inputMessage);
    setCalculatedDigest(digest);
    incrementSessionOps(1);
  };

  const handleVerify = async () => {
    setVerificationError('');
    if (!inputMessage) {
      setVerificationResult(null);
      return;
    }

    try {
      const result = await verifySha256(inputMessage, expectedDigest);
      setCalculatedDigest(result.computedDigest);
      setVerificationResult({ tested: true, matches: result.matches });
      incrementSessionOps(1);
    } catch {
      setVerificationResult(null);
      setVerificationError(t('Enter a valid 64-character hexadecimal reference digest.'));
    }
  };

  const handleRunAvalancheTest = async () => {
    const d1 = await sha256(inputMessage);
    const d2 = await sha256(tamperedInput);
    setTamperedDigest(d2);

    const stats = computeHexHammingDistance(d1, d2);
    setAvalancheStats(stats);
    incrementSessionOps(1);
  };

  const handleQuickTamper1Bit = () => {
    if (!inputMessage) return;
    // Invert the last character
    const lastChar = inputMessage[inputMessage.length - 1];
    const newChar = lastChar === '!' ? '.' : '!';
    const modified = inputMessage.slice(0, -1) + newChar;
    setTamperedInput(modified);
    sha256(modified).then((d2) => {
      setTamperedDigest(d2);
      if (calculatedDigest) {
        setAvalancheStats(computeHexHammingDistance(calculatedDigest, d2));
      }
    });
    incrementSessionOps(1);
  };

  const handleCopyDigest = () => {
    if (!calculatedDigest) return;
    navigator.clipboard.writeText(calculatedDigest);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-16">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#243324]/10 dark:border-white/10 pb-6">
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono uppercase tracking-wider bg-[#1F2B1D]/10 dark:bg-white/10 text-[#1F2B1D] dark:text-[#F4EFE6]">
              {t("Cryptographic Integrity")}</span>
            <span className="text-xs font-mono text-[#657351] dark:text-[#A3B59E]">
              {t("NIST FIPS 180-4 • SHA-256")}</span>
          </div>
          <h1 className="font-display text-3xl sm:text-4xl text-[#1F2B1D] dark:text-[#F4EFE6] font-normal tracking-tight">
            {t("Cryptographic Hashing & Integrity")}</h1>
        </div>

        <div className="flex items-center gap-2 text-xs font-mono text-[#657351] dark:text-[#A3B59E] bg-[#F5F2EB] dark:bg-[#1A2619] px-3.5 py-2 rounded-xl border border-[#243324]/10 dark:border-white/10">
          <Hash className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          <span>{t("Digest Width: 256 bits (64 hex characters)")}</span>
        </div>
      </div>

      {/* Main 2-Column Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Column: Hash Generator & Verification (7 cols) */}
        <div className="lg:col-span-7 space-y-6">
          {/* Input Message Card */}
          <div className="p-6 rounded-3xl bg-white dark:bg-[#1A2619] border border-[#243324]/10 dark:border-white/10 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold uppercase tracking-wider text-[#1F2B1D] dark:text-[#F4EFE6]">
                {t("1. Original Input Text")}</label>
              <span className="text-[11px] font-mono text-[#657351] dark:text-[#A3B59E]">
                {formatNumber(new TextEncoder().encode(inputMessage).byteLength)} {t("bytes")}</span>
            </div>

            <textarea
              rows={4}
              value={inputMessage}
              onChange={(e) => {
                setInputMessage(e.target.value);
                setVerificationResult(null);
              }}
              dir="auto"
              placeholder={t("Enter message to generate 256-bit SHA-256 digest...")}
              className="w-full p-4 rounded-xl bg-[#FBF9F5] dark:bg-[#131D12] border border-[#243324]/15 dark:border-white/15 text-xs sm:text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#1F2B1D] dark:focus:ring-[#CBD7C7] text-[#1F2B1D] dark:text-[#F4EFE6] leading-relaxed resize-y"
            />

            <button
              type="button"
              onClick={handleComputeHash}
              className="px-5 py-2.5 rounded-full text-xs font-semibold bg-[#1F2B1D] dark:bg-[#CBD7C7] text-white dark:text-[#1F2B1D] hover:bg-[#2C3E2A] dark:hover:bg-white transition-all flex items-center gap-2 cursor-pointer shadow-xs"
            >
              <Zap className="w-3.5 h-3.5" />
              <span>{t("Calculate SHA-256 Digest")}</span>
            </button>
          </div>

          {/* Computed Digest Output Card */}
          <div className="p-6 rounded-3xl bg-white dark:bg-[#1A2619] border border-[#243324]/10 dark:border-white/10 shadow-xs space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold uppercase tracking-wider text-[#1F2B1D] dark:text-[#F4EFE6]">
                {t("2. Calculated SHA-256 Digest")}</label>
              <button
                type="button"
                onClick={handleCopyDigest}
                className="text-xs font-mono text-[#1F2B1D] dark:text-[#CBD7C7] hover:underline flex items-center gap-1 cursor-pointer"
              >
                {copied ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                <span>{t(copied ? 'Copied' : 'Copy Digest')}</span>
              </button>
            </div>

            <div dir="ltr" className="p-4 rounded-xl bg-[#FBF9F5] dark:bg-[#131D12] border border-[#243324]/15 dark:border-white/15 font-mono text-xs text-[#1F2B1D] dark:text-[#F4EFE6] break-all leading-relaxed select-all">
              {calculatedDigest || t('Computing digest...')}
            </div>

            <button
              type="button"
              disabled={!calculatedDigest}
              onClick={() => {
                setExpectedDigest(calculatedDigest);
                setVerificationError('');
                setVerificationResult(null);
              }}
              className="text-xs font-semibold text-[#1F2B1D] dark:text-[#CBD7C7] hover:underline disabled:cursor-not-allowed disabled:opacity-50"
            >
              {t('Use this digest as the reference')}
            </button>
          </div>

          {/* Verification Comparison Card */}
          <div className="p-6 rounded-3xl bg-white dark:bg-[#1A2619] border border-[#243324]/10 dark:border-white/10 shadow-xs space-y-4">
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#1F2B1D] dark:text-[#F4EFE6]">
              {t("3. Integrity Verification Against Expected Reference")}</label>

            <div className="space-y-1.5">
              <span className="text-[11px] font-mono text-[#657351] dark:text-[#A3B59E]">
                {t("Expected Reference Digest (64 hex characters):")}</span>
              <input
                type="text"
                value={expectedDigest}
                onChange={(e) => {
                  setExpectedDigest(e.target.value);
                  setVerificationError('');
                  setVerificationResult(null);
                }}
                dir="ltr"
                placeholder={t("Paste expected 64-char hash to verify against...")}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#FBF9F5] dark:bg-[#131D12] border border-[#243324]/15 dark:border-white/15 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-[#1F2B1D] dark:focus:ring-[#CBD7C7] text-[#1F2B1D] dark:text-[#F4EFE6]"
              />
            </div>

            <button
              type="button"
              onClick={handleVerify}
              className="px-5 py-2.5 rounded-full text-xs font-semibold bg-[#1F2B1D] dark:bg-[#384E36] text-white hover:bg-[#2c402a] transition-all flex items-center gap-2 cursor-pointer shadow-xs"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>{t("Verify Integrity Match")}</span>
            </button>

            {verificationError && (
              <div className="rounded-xl border border-rose-500/20 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-900 dark:text-rose-200">
                {verificationError}
              </div>
            )}

            {/* Verification Result Banner */}
            <AnimatePresence mode="wait">
              {verificationResult?.tested && (
                <motion.div
                  initial={{ opacity: 0, y: 5 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -5 }}
                  className={`p-4 rounded-2xl border text-xs flex items-center gap-3 ${
                    verificationResult.matches
                      ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-900 dark:text-emerald-200'
                      : 'bg-rose-500/10 border-rose-500/20 text-rose-900 dark:text-rose-200'
                  }`}
                >
                  {verificationResult.matches ? (
                    <>
                      <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <div>
                        <strong>{t("INTEGRITY VERIFIED:")}</strong> {t("The calculated digest matches the expected reference exactly. No modifications detected.")}</div>
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0" />
                      <div>
                        <strong>{t("INTEGRITY MISMATCH:")}</strong> {t("The calculated digest does not match the reference hash. The message has been tampered with or corrupted.")}</div>
                    </>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* Right Column: Live Avalanche Effect & Educational Insight (5 cols) */}
        <div className="lg:col-span-5 space-y-6">
          {/* Avalanche Effect Simulator */}
          <div className="p-6 rounded-3xl bg-white dark:bg-[#1A2619] border border-[#243324]/10 dark:border-white/10 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-[#1F2B1D] dark:text-[#F4EFE6] flex items-center gap-1.5">
                <Activity className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>{t("Avalanche Effect Demonstration")}</span>
              </h4>
              <button
                type="button"
                onClick={handleQuickTamper1Bit}
                className="text-[11px] font-mono text-rose-700 dark:text-rose-400 hover:underline cursor-pointer"
              >
                {t("Invert 1 Char →")}</button>
            </div>


            <div className="space-y-1.5">
              <label className="text-[11px] font-mono text-[#657351] dark:text-[#A3B59E]">
                {t("Tampered / Altered Input Text:")}</label>
              <input
                type="text"
                value={tamperedInput}
                onChange={(e) => setTamperedInput(e.target.value)}
                dir="auto"
                className="w-full px-3.5 py-2 rounded-xl bg-[#FBF9F5] dark:bg-[#131D12] border border-[#243324]/15 dark:border-white/15 text-xs font-mono text-[#1F2B1D] dark:text-[#F4EFE6]"
              />
            </div>

            <button
              type="button"
              onClick={handleRunAvalancheTest}
              className="w-full py-2.5 px-4 rounded-xl text-xs font-semibold bg-[#F5F2EB] dark:bg-[#233522] text-[#1F2B1D] dark:text-[#CBD7C7] hover:bg-[#eae5da] dark:hover:bg-[#2c402a] transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{t("Measure Live Bit Difference")}</span>
            </button>

            {/* Avalanche Metrics */}
            {avalancheStats && (
              <div className="p-4 rounded-2xl bg-[#F5F2EB] dark:bg-[#233522] border border-[#243324]/10 dark:border-white/10 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="font-display text-2xl sm:text-3xl text-[#1F2B1D] dark:text-[#F4EFE6] block">
                      <bdi dir="ltr">{formatNumber(avalancheStats.percentChanged)}{t("%")}</bdi></span>
                    <span className="text-[10px] font-mono uppercase text-[#657351] dark:text-[#A3B59E]">
                      {t("Output Bits Inverted")}</span>
                  </div>
                  <div className="text-end">
                    <span className="font-display text-xl text-[#1F2B1D] dark:text-[#F4EFE6] block">
                      <bdi dir="ltr">{formatNumber(avalancheStats.bitsChanged)} {' '}{t("/")}{' '}{formatNumber(avalancheStats.totalBits)}</bdi>
                    </span>
                    <span className="text-[10px] font-mono uppercase text-[#657351] dark:text-[#A3B59E]">
                      {t("Hamming Distance")}</span>
                  </div>
                </div>

                {/* Visual Progress Bar */}
                <div className="w-full h-2 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-emerald-600 dark:bg-emerald-400 rounded-full transition-all duration-500"
                    style={{ width: `${Math.min(avalancheStats.percentChanged, 100)}%` }}
                  />
                </div>

                <div className="p-3 rounded-xl bg-white dark:bg-[#1A2619] border border-[#243324]/10 dark:border-white/10 space-y-1.5 text-[10px] font-mono text-[#657351] dark:text-[#A3B59E]">
                  <strong className="text-[#1F2B1D] dark:text-[#F4EFE6] block">
                    {t("Measurement Input Reconciliation:")}</strong>
                  <div>{t("• Pair A (Test T-13): \"Message A100\" vs \"Message A101\" &rarr; 140 / 256 bits (54.7%)")}</div>
                  <div>{t("• Pair B (Sentence Demo): \"The quick brown fox jumps over the lazy dog\" vs trailing \".\" &rarr; 124 / 256 bits (48.4%)")}</div>
                </div>
              </div>
            )}
          </div>

          {/* Educational Insight Card */}
          <div className="p-6 rounded-3xl bg-[#F5F2EB] dark:bg-[#172216] border border-[#243324]/10 dark:border-white/10 space-y-3 text-xs text-[#4A5D44] dark:text-[#CBD7C7] leading-relaxed">
            <h5 className="font-semibold uppercase tracking-wider text-[#1F2B1D] dark:text-[#F4EFE6] flex items-center gap-1.5">
              <Info className="w-4 h-4 text-[#657351] dark:text-[#A3B59E]" />
              <span>{t("Cryptographic Hashing vs Encryption")}</span>
            </h5>
            <p>
              <strong>{t("SHA-256 is an irreversible one-way function.")}</strong> {t("It possesses no decryption key or reverse operation.")}</p>
            <p>
              <strong>{t("Integrity vs Authenticity:")}</strong> {t("SHA-256 alone detects accidental or malicious modification when compared against a trusted reference. However, it does not authenticate the sender without a secret key (HMAC or digital signature).")}</p>
          </div>
        </div>
      </div>
    </div>
  );
};

