import React, { useState, useRef, useCallback } from 'react';

// ============================================
// Redact - PII Sanitization App
// Same design language as VoxScribe
// ============================================

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:8001';

const Redact = () => {
  const [appState, setAppState] = useState('welcome'); // welcome, processing, complete, error
  const [isDragging, setIsDragging] = useState(false);
  const [file, setFile] = useState(null);
  const [directText, setDirectText] = useState('');
  const [inputMode, setInputMode] = useState('file'); // file or text
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [copied, setCopied] = useState(false);
  const [showOriginal, setShowOriginal] = useState(false);
  const [highlightPII, setHighlightPII] = useState(true);
  const fileInputRef = useRef(null);

  // Process file upload
  const processFile = async (selectedFile) => {
    setFile(selectedFile);
    setAppState('processing');
    setError(null);

    const formData = new FormData();
    formData.append('file', selectedFile);

    try {
      const response = await fetch(`${API_BASE_URL}/api/redact/file`, {
        method: 'POST',
        body: formData,
      });

      if (response.ok) {
        const data = await response.json();
        setResult(data);
        setAppState('complete');
      } else {
        const errorData = await response.json();
        setError(errorData.detail || 'Processing failed');
        setAppState('error');
      }
    } catch (err) {
      setError(err.message || 'Network error');
      setAppState('error');
    }
  };

  // Process direct text input
  const processText = async () => {
    if (!directText.trim()) {
      setError('Please enter some text to redact');
      return;
    }

    setAppState('processing');
    setError(null);

    try {
      const response = await fetch(`${API_BASE_URL}/api/redact`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ text: directText }),
      });

      if (response.ok) {
        const data = await response.json();
        setResult(data);
        setAppState('complete');
      } else {
        const errorData = await response.json();
        setError(errorData.detail || 'Processing failed');
        setAppState('error');
      }
    } catch (err) {
      setError(err.message || 'Network error');
      setAppState('error');
    }
  };

  // Event handlers
  const handleDragOver = useCallback((e) => {
    e.preventDefault();
    setIsDragging(true);
  }, []);

  const handleDragLeave = useCallback((e) => {
    e.preventDefault();
    setIsDragging(false);
  }, []);

  const handleDrop = useCallback((e) => {
    e.preventDefault();
    setIsDragging(false);
    const droppedFile = e.dataTransfer.files[0];
    if (droppedFile && isValidFileType(droppedFile)) {
      processFile(droppedFile);
    } else {
      setError('Please upload a text file (.txt, .md, .csv)');
    }
  }, []);

  const handleFileSelect = (e) => {
    const selectedFile = e.target.files[0];
    if (selectedFile && isValidFileType(selectedFile)) {
      processFile(selectedFile);
    } else {
      setError('Please upload a text file (.txt, .md, .csv)');
    }
  };

  const isValidFileType = (file) => {
    const validExtensions = ['.txt', '.text', '.md', '.csv'];
    return validExtensions.some(ext => file.name.toLowerCase().endsWith(ext));
  };

  const handleCopy = (text) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownload = async () => {
    if (!result) return;
    
    try {
      const response = await fetch(`${API_BASE_URL}/api/results/${result.id}/download`);
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${result.filename.replace(/\.[^/.]+$/, '')}_redacted.txt`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Download failed:', err);
    }
  };

  const handleReset = () => {
    setAppState('welcome');
    setFile(null);
    setDirectText('');
    setResult(null);
    setError(null);
    setShowOriginal(false);
  };

  const formatFileSize = (bytes) => {
    if (!bytes) return '';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  // Render text with highlighted redactions
  const renderHighlightedText = (text, piiItems) => {
    if (!highlightPII || !piiItems || piiItems.length === 0) {
      return <pre className="text-content">{text}</pre>;
    }

    // Create segments with highlights
    const segments = [];
    let lastIndex = 0;

    // Sort PII by position in redacted text
    const sortedPII = [...piiItems].sort((a, b) => {
      const posA = text.indexOf(a.replacement);
      const posB = text.indexOf(b.replacement);
      return posA - posB;
    });

    sortedPII.forEach((item, idx) => {
      const pos = text.indexOf(item.replacement, lastIndex);
      if (pos >= 0) {
        // Add text before this redaction
        if (pos > lastIndex) {
          segments.push({
            type: 'text',
            content: text.slice(lastIndex, pos)
          });
        }
        // Add the redaction
        segments.push({
          type: 'redaction',
          content: item.replacement,
          category: item.category,
          original: item.original
        });
        lastIndex = pos + item.replacement.length;
      }
    });

    // Add remaining text
    if (lastIndex < text.length) {
      segments.push({
        type: 'text',
        content: text.slice(lastIndex)
      });
    }

    return (
      <pre className="text-content">
        {segments.map((seg, idx) => 
          seg.type === 'text' ? (
            <span key={idx}>{seg.content}</span>
          ) : (
            <span 
              key={idx} 
              className="redaction-highlight"
              data-category={seg.category}
              title={`Original: ${seg.original}`}
            >
              {seg.content}
            </span>
          )
        )}
      </pre>
    );
  };

  const totalPIICount = result ? result.pii_found.length : 0;

  return (
    <div className="app-container">
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Sans:ital,opsz,wght@0,9..40,300;0,9..40,400;0,9..40,500;0,9..40,600;0,9..40,700;1,9..40,400&family=Fraunces:ital,opsz,wght@0,9..144,400;0,9..144,500;0,9..144,600;0,9..144,700;1,9..144,400&display=swap');
        
        :root {
          --color-bg: #0D0D0F;
          --color-surface: #16161A;
          --color-surface-elevated: #1E1E24;
          --color-surface-hover: #26262E;
          --color-border: #2A2A35;
          --color-border-subtle: #1F1F28;
          --color-text-primary: #FAFAFA;
          --color-text-secondary: #A0A0AB;
          --color-text-tertiary: #6B6B76;
          --color-accent: #EF4444;
          --color-accent-soft: rgba(239, 68, 68, 0.12);
          --color-success: #10B981;
          --color-success-soft: rgba(16, 185, 129, 0.12);
          --color-warning: #F59E0B;
          --color-warning-soft: rgba(245, 158, 11, 0.12);
          --color-error: #EF4444;
          --color-error-soft: rgba(239, 68, 68, 0.12);
          --font-display: 'Fraunces', Georgia, serif;
          --font-body: 'DM Sans', -apple-system, sans-serif;
          --font-mono: 'SF Mono', 'Fira Code', monospace;
          --radius-sm: 8px;
          --radius-md: 12px;
          --radius-lg: 20px;
          --radius-xl: 28px;
          --shadow-glow: 0 0 60px rgba(239, 68, 68, 0.15);
          --transition-fast: 150ms cubic-bezier(0.4, 0, 0.2, 1);
          --transition-smooth: 300ms cubic-bezier(0.4, 0, 0.2, 1);
          --transition-spring: 500ms cubic-bezier(0.34, 1.56, 0.64, 1);
        }

        *, *::before, *::after {
          box-sizing: border-box;
          margin: 0;
          padding: 0;
        }

        .app-container {
          min-height: 100vh;
          background: var(--color-bg);
          color: var(--color-text-primary);
          font-family: var(--font-body);
          overflow-x: hidden;
          position: relative;
        }

        .ambient-gradient {
          position: fixed;
          top: -50%;
          left: -50%;
          width: 200%;
          height: 200%;
          background: 
            radial-gradient(ellipse at 20% 20%, rgba(239, 68, 68, 0.08) 0%, transparent 50%),
            radial-gradient(ellipse at 80% 80%, rgba(139, 92, 246, 0.06) 0%, transparent 50%),
            radial-gradient(ellipse at 50% 50%, rgba(245, 158, 11, 0.04) 0%, transparent 60%);
          pointer-events: none;
          z-index: 0;
          animation: ambientShift 20s ease-in-out infinite;
        }

        @keyframes ambientShift {
          0%, 100% { transform: translate(0, 0) rotate(0deg); }
          33% { transform: translate(2%, 2%) rotate(1deg); }
          66% { transform: translate(-1%, 1%) rotate(-1deg); }
        }

        .noise-overlay {
          position: fixed;
          top: 0;
          left: 0;
          width: 100%;
          height: 100%;
          opacity: 0.03;
          pointer-events: none;
          z-index: 1;
          background-image: url("data:image/svg+xml,%3Csvg viewBox='0 0 256 256' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noise'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noise)'/%3E%3C/svg%3E");
        }

        .header {
          position: fixed;
          top: 0;
          left: 0;
          right: 0;
          z-index: 100;
          padding: 20px 40px;
          display: flex;
          justify-content: space-between;
          align-items: center;
          background: linear-gradient(to bottom, var(--color-bg) 0%, transparent 100%);
        }

        .logo {
          display: flex;
          align-items: center;
          gap: 14px;
          text-decoration: none;
          color: inherit;
          cursor: pointer;
        }

        .logo-mark {
          width: 44px;
          height: 44px;
          background: linear-gradient(135deg, var(--color-accent) 0%, #DC2626 100%);
          border-radius: var(--radius-md);
          display: flex;
          align-items: center;
          justify-content: center;
          box-shadow: var(--shadow-glow);
          position: relative;
          overflow: hidden;
        }

        .logo-mark::before {
          content: '';
          position: absolute;
          inset: 2px;
          background: var(--color-surface);
          border-radius: 10px;
        }

        .logo-mark svg {
          position: relative;
          z-index: 1;
        }

        .logo-text {
          font-family: var(--font-display);
          font-size: 24px;
          font-weight: 600;
          letter-spacing: -0.02em;
        }

        .header-actions {
          display: flex;
          align-items: center;
          gap: 12px;
        }

        .btn {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          padding: 12px 20px;
          font-family: var(--font-body);
          font-size: 14px;
          font-weight: 500;
          border-radius: var(--radius-md);
          border: none;
          cursor: pointer;
          transition: all var(--transition-fast);
        }

        .btn-secondary {
          background: var(--color-surface-elevated);
          color: var(--color-text-primary);
          border: 1px solid var(--color-border);
        }

        .btn-secondary:hover {
          background: var(--color-surface-hover);
          border-color: var(--color-border);
        }

        .btn-primary {
          background: linear-gradient(135deg, var(--color-accent) 0%, #DC2626 100%);
          color: white;
          font-weight: 600;
          box-shadow: 0 4px 20px rgba(239, 68, 68, 0.3);
        }

        .btn-primary:hover {
          transform: translateY(-1px);
          box-shadow: 0 6px 30px rgba(239, 68, 68, 0.4);
        }

        .btn-ghost {
          background: transparent;
          color: var(--color-text-secondary);
          padding: 10px 16px;
        }

        .btn-ghost:hover {
          color: var(--color-text-primary);
          background: var(--color-surface);
        }

        .main-content {
          position: relative;
          z-index: 2;
          min-height: 100vh;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          padding: 120px 40px 60px;
        }

        /* Welcome State */
        .welcome-container {
          max-width: 720px;
          width: 100%;
          text-align: center;
          animation: fadeInUp 600ms cubic-bezier(0.4, 0, 0.2, 1);
        }

        @keyframes fadeInUp {
          from { opacity: 0; transform: translateY(30px); }
          to { opacity: 1; transform: translateY(0); }
        }

        .welcome-badge {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          padding: 8px 16px;
          background: var(--color-accent-soft);
          color: var(--color-accent);
          font-size: 13px;
          font-weight: 600;
          border-radius: 100px;
          margin-bottom: 32px;
          letter-spacing: 0.02em;
        }

        .welcome-badge-icon {
          font-size: 14px;
        }

        .welcome-title {
          font-family: var(--font-display);
          font-size: 52px;
          font-weight: 600;
          line-height: 1.1;
          letter-spacing: -0.03em;
          margin-bottom: 20px;
          background: linear-gradient(135deg, var(--color-text-primary) 0%, var(--color-text-secondary) 100%);
          -webkit-background-clip: text;
          -webkit-text-fill-color: transparent;
          background-clip: text;
        }

        .welcome-subtitle {
          font-size: 18px;
          color: var(--color-text-secondary);
          line-height: 1.6;
          margin-bottom: 48px;
          max-width: 520px;
          margin-left: auto;
          margin-right: auto;
        }

        /* Input Mode Toggle */
        .input-mode-toggle {
          display: inline-flex;
          background: var(--color-surface);
          border-radius: var(--radius-md);
          padding: 4px;
          margin-bottom: 24px;
          border: 1px solid var(--color-border-subtle);
        }

        .mode-btn {
          padding: 10px 20px;
          font-family: var(--font-body);
          font-size: 14px;
          font-weight: 500;
          background: transparent;
          border: none;
          border-radius: var(--radius-sm);
          color: var(--color-text-tertiary);
          cursor: pointer;
          transition: all var(--transition-fast);
        }

        .mode-btn.active {
          background: var(--color-surface-elevated);
          color: var(--color-text-primary);
        }

        .mode-btn:hover:not(.active) {
          color: var(--color-text-secondary);
        }

        /* Upload Zone */
        .upload-zone {
          position: relative;
          background: var(--color-surface);
          border: 2px dashed var(--color-border);
          border-radius: var(--radius-xl);
          padding: 60px 40px;
          cursor: pointer;
          transition: all var(--transition-smooth);
          overflow: hidden;
        }

        .upload-zone::before {
          content: '';
          position: absolute;
          inset: 0;
          background: radial-gradient(circle at 50% 50%, var(--color-accent-soft) 0%, transparent 70%);
          opacity: 0;
          transition: opacity var(--transition-smooth);
        }

        .upload-zone:hover,
        .upload-zone.dragging {
          border-color: var(--color-accent);
          background: var(--color-surface-elevated);
        }

        .upload-zone:hover::before,
        .upload-zone.dragging::before {
          opacity: 1;
        }

        .upload-zone.dragging {
          transform: scale(1.02);
          box-shadow: var(--shadow-glow);
        }

        .upload-content {
          position: relative;
          z-index: 1;
        }

        .upload-icon-container {
          width: 88px;
          height: 88px;
          margin: 0 auto 28px;
          position: relative;
        }

        .upload-icon-ring {
          position: absolute;
          inset: 0;
          border: 2px solid var(--color-border);
          border-radius: 50%;
          transition: all var(--transition-smooth);
        }

        .upload-zone:hover .upload-icon-ring,
        .upload-zone.dragging .upload-icon-ring {
          border-color: var(--color-accent);
          transform: scale(1.15);
          opacity: 0.5;
        }

        .upload-icon {
          position: absolute;
          inset: 0;
          display: flex;
          align-items: center;
          justify-content: center;
          background: var(--color-surface-elevated);
          border-radius: 50%;
          color: var(--color-text-secondary);
          transition: all var(--transition-smooth);
        }

        .upload-zone:hover .upload-icon,
        .upload-zone.dragging .upload-icon {
          color: var(--color-accent);
          background: var(--color-surface-hover);
        }

        .upload-title {
          font-size: 18px;
          font-weight: 600;
          margin-bottom: 8px;
          color: var(--color-text-primary);
        }

        .upload-hint {
          font-size: 14px;
          color: var(--color-text-tertiary);
        }

        .upload-hint span {
          color: var(--color-accent);
          font-weight: 500;
        }

        .supported-formats {
          display: flex;
          justify-content: center;
          gap: 8px;
          margin-top: 28px;
        }

        .format-tag {
          padding: 6px 12px;
          background: var(--color-surface-elevated);
          border-radius: 100px;
          font-size: 12px;
          color: var(--color-text-tertiary);
          font-weight: 500;
        }

        .hidden-input {
          display: none;
        }

        /* Text Input Area */
        .text-input-container {
          background: var(--color-surface);
          border: 1px solid var(--color-border);
          border-radius: var(--radius-xl);
          overflow: hidden;
        }

        .text-input {
          width: 100%;
          min-height: 300px;
          padding: 24px;
          background: transparent;
          border: none;
          outline: none;
          font-family: var(--font-mono);
          font-size: 14px;
          line-height: 1.6;
          color: var(--color-text-primary);
          resize: vertical;
        }

        .text-input::placeholder {
          color: var(--color-text-tertiary);
        }

        .text-input-footer {
          display: flex;
          justify-content: space-between;
          align-items: center;
          padding: 16px 24px;
          border-top: 1px solid var(--color-border-subtle);
          background: var(--color-surface-elevated);
        }

        .char-count {
          font-size: 13px;
          color: var(--color-text-tertiary);
        }

        /* Features */
        .features-grid {
          display: grid;
          grid-template-columns: repeat(3, 1fr);
          gap: 16px;
          margin-top: 48px;
          width: 100%;
        }

        .feature-card {
          background: var(--color-surface);
          border: 1px solid var(--color-border-subtle);
          border-radius: var(--radius-lg);
          padding: 24px;
          text-align: left;
          transition: all var(--transition-fast);
        }

        .feature-card:hover {
          background: var(--color-surface-elevated);
          border-color: var(--color-border);
          transform: translateY(-2px);
        }

        .feature-icon {
          width: 40px;
          height: 40px;
          background: var(--color-surface-elevated);
          border-radius: var(--radius-sm);
          display: flex;
          align-items: center;
          justify-content: center;
          margin-bottom: 16px;
          font-size: 18px;
        }

        .feature-title {
          font-size: 15px;
          font-weight: 600;
          margin-bottom: 6px;
          color: var(--color-text-primary);
        }

        .feature-desc {
          font-size: 13px;
          color: var(--color-text-tertiary);
          line-height: 1.5;
        }

        /* Processing State */
        .processing-container {
          max-width: 480px;
          width: 100%;
          text-align: center;
          animation: fadeInUp 400ms cubic-bezier(0.4, 0, 0.2, 1);
        }

        .processing-visual {
          width: 140px;
          height: 140px;
          margin: 0 auto 40px;
          position: relative;
        }

        .processing-ring {
          position: absolute;
          inset: 0;
          border: 3px solid var(--color-border);
          border-radius: 50%;
        }

        .processing-ring-active {
          position: absolute;
          inset: 0;
          border: 3px solid transparent;
          border-top-color: var(--color-accent);
          border-radius: 50%;
          animation: spin 1s linear infinite;
        }

        @keyframes spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }

        .processing-inner {
          position: absolute;
          inset: 20px;
          background: var(--color-surface);
          border-radius: 50%;
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 32px;
        }

        .processing-title {
          font-family: var(--font-display);
          font-size: 28px;
          font-weight: 600;
          margin-bottom: 12px;
          color: var(--color-text-primary);
        }

        .processing-subtitle {
          font-size: 15px;
          color: var(--color-text-secondary);
        }

        /* Complete State */
        .complete-container {
          max-width: 1400px;
          width: 100%;
          animation: fadeInUp 500ms cubic-bezier(0.4, 0, 0.2, 1);
        }

        .complete-header {
          display: flex;
          justify-content: space-between;
          align-items: flex-start;
          margin-bottom: 32px;
          flex-wrap: wrap;
          gap: 24px;
        }

        .complete-title-section {
          flex: 1;
          min-width: 300px;
        }

        .complete-badge {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          padding: 6px 14px;
          background: var(--color-success-soft);
          color: var(--color-success);
          font-size: 12px;
          font-weight: 600;
          border-radius: 100px;
          margin-bottom: 16px;
          letter-spacing: 0.03em;
          text-transform: uppercase;
        }

        .complete-title {
          font-family: var(--font-display);
          font-size: 32px;
          font-weight: 600;
          letter-spacing: -0.02em;
          margin-bottom: 8px;
          color: var(--color-text-primary);
        }

        .complete-meta {
          display: flex;
          align-items: center;
          gap: 20px;
          flex-wrap: wrap;
        }

        .meta-item {
          display: flex;
          align-items: center;
          gap: 8px;
          font-size: 14px;
          color: var(--color-text-tertiary);
        }

        .complete-actions {
          display: flex;
          gap: 12px;
          flex-wrap: wrap;
        }

        /* Results Layout */
        .results-layout {
          display: grid;
          grid-template-columns: 1fr 320px;
          gap: 32px;
        }

        @media (max-width: 1000px) {
          .results-layout {
            grid-template-columns: 1fr;
          }
        }

        /* Text Panel */
        .text-panel {
          background: var(--color-surface);
          border: 1px solid var(--color-border);
          border-radius: var(--radius-xl);
          overflow: hidden;
        }

        .text-panel-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 16px 24px;
          border-bottom: 1px solid var(--color-border-subtle);
          background: var(--color-surface-elevated);
        }

        .view-toggle {
          display: flex;
          background: var(--color-surface);
          border-radius: var(--radius-sm);
          padding: 3px;
          border: 1px solid var(--color-border);
        }

        .view-toggle-btn {
          padding: 8px 16px;
          font-family: var(--font-body);
          font-size: 13px;
          font-weight: 500;
          background: transparent;
          border: none;
          border-radius: 6px;
          color: var(--color-text-tertiary);
          cursor: pointer;
          transition: all var(--transition-fast);
        }

        .view-toggle-btn.active {
          background: var(--color-accent-soft);
          color: var(--color-accent);
        }

        .panel-actions {
          display: flex;
          gap: 8px;
        }

        .icon-btn {
          width: 36px;
          height: 36px;
          display: flex;
          align-items: center;
          justify-content: center;
          background: var(--color-surface);
          border: 1px solid var(--color-border);
          border-radius: var(--radius-sm);
          color: var(--color-text-tertiary);
          cursor: pointer;
          transition: all var(--transition-fast);
        }

        .icon-btn:hover {
          background: var(--color-surface-hover);
          color: var(--color-text-primary);
        }

        .text-panel-content {
          padding: 24px;
          max-height: 600px;
          overflow-y: auto;
        }

        .text-content {
          font-family: var(--font-mono);
          font-size: 13px;
          line-height: 1.8;
          color: var(--color-text-secondary);
          white-space: pre-wrap;
          word-break: break-word;
          margin: 0;
        }

        .redaction-highlight {
          background: var(--color-accent-soft);
          color: var(--color-accent);
          padding: 2px 6px;
          border-radius: 4px;
          font-weight: 500;
          cursor: help;
        }

        /* Info Panel */
        .info-panel {
          display: flex;
          flex-direction: column;
          gap: 20px;
        }

        .info-card {
          background: var(--color-surface);
          border: 1px solid var(--color-border);
          border-radius: var(--radius-lg);
          padding: 24px;
        }

        .info-card-title {
          font-size: 12px;
          font-weight: 600;
          color: var(--color-text-tertiary);
          text-transform: uppercase;
          letter-spacing: 0.05em;
          margin-bottom: 16px;
        }

        .stats-highlight {
          text-align: center;
          padding: 24px;
          background: var(--color-accent-soft);
          border-radius: var(--radius-md);
          margin-bottom: 16px;
        }

        .stats-number {
          font-family: var(--font-display);
          font-size: 48px;
          font-weight: 700;
          color: var(--color-accent);
        }

        .stats-label {
          font-size: 14px;
          color: var(--color-text-secondary);
          margin-top: 4px;
        }

        .pii-category-list {
          display: flex;
          flex-direction: column;
          gap: 10px;
        }

        .pii-category-item {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 12px 14px;
          background: var(--color-surface-elevated);
          border-radius: var(--radius-sm);
        }

        .pii-category-info {
          display: flex;
          align-items: center;
          gap: 10px;
        }

        .pii-category-icon {
          font-size: 16px;
        }

        .pii-category-label {
          font-size: 13px;
          color: var(--color-text-primary);
        }

        .pii-category-count {
          font-size: 13px;
          font-weight: 600;
          color: var(--color-accent);
          background: var(--color-accent-soft);
          padding: 4px 10px;
          border-radius: 100px;
        }

        /* Error State */
        .error-container {
          max-width: 480px;
          width: 100%;
          text-align: center;
          animation: fadeInUp 400ms cubic-bezier(0.4, 0, 0.2, 1);
        }

        .error-card {
          background: var(--color-surface);
          border: 1px solid var(--color-error);
          border-radius: var(--radius-xl);
          padding: 48px;
        }

        .error-icon {
          width: 64px;
          height: 64px;
          background: var(--color-error-soft);
          border-radius: 50%;
          display: flex;
          align-items: center;
          justify-content: center;
          margin: 0 auto 24px;
          font-size: 28px;
        }

        .error-title {
          font-family: var(--font-display);
          font-size: 24px;
          font-weight: 600;
          margin-bottom: 12px;
          color: var(--color-text-primary);
        }

        .error-message {
          font-size: 15px;
          color: var(--color-text-secondary);
          margin-bottom: 32px;
        }

        /* Toast */
        .toast {
          position: fixed;
          bottom: 32px;
          left: 50%;
          transform: translateX(-50%) translateY(100px);
          background: var(--color-surface-elevated);
          border: 1px solid var(--color-border);
          border-radius: var(--radius-md);
          padding: 14px 24px;
          display: flex;
          align-items: center;
          gap: 12px;
          box-shadow: 0 20px 60px rgba(0, 0, 0, 0.5);
          z-index: 1000;
          opacity: 0;
          transition: all var(--transition-spring);
        }

        .toast.visible {
          transform: translateX(-50%) translateY(0);
          opacity: 1;
        }

        .toast-icon {
          font-size: 18px;
        }

        .toast-text {
          font-size: 14px;
          font-weight: 500;
          color: var(--color-text-primary);
        }

        @media (max-width: 768px) {
          .header {
            padding: 16px 20px;
          }

          .main-content {
            padding: 100px 20px 40px;
          }

          .welcome-title {
            font-size: 36px;
          }

          .features-grid {
            grid-template-columns: 1fr;
          }

          .complete-title {
            font-size: 24px;
          }
        }
      `}</style>

      <div className="ambient-gradient" />
      <div className="noise-overlay" />

      <header className="header">
        <div className="logo" onClick={handleReset}>
          <div className="logo-mark">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
              <path d="M7 11V7a5 5 0 0 1 10 0v4" />
            </svg>
          </div>
          <span className="logo-text">Redact</span>
        </div>
        <div className="header-actions">
          {appState === 'complete' && (
            <button className="btn btn-secondary" onClick={handleReset}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M12 5v14M5 12h14" />
              </svg>
              New Redaction
            </button>
          )}
        </div>
      </header>

      <main className="main-content">
        {/* Welcome State */}
        {appState === 'welcome' && (
          <div className="welcome-container">
            <div className="welcome-badge">
              <span className="welcome-badge-icon">🛡️</span>
              AI-Powered PII Detection
            </div>
            <h1 className="welcome-title">Sanitize sensitive data from your documents</h1>
            <p className="welcome-subtitle">
              Upload transcripts or text files and automatically detect and redact credit cards, SSNs, emails, phone numbers, and other PII.
            </p>

            <div className="input-mode-toggle">
              <button 
                className={`mode-btn ${inputMode === 'file' ? 'active' : ''}`}
                onClick={() => setInputMode('file')}
              >
                Upload File
              </button>
              <button 
                className={`mode-btn ${inputMode === 'text' ? 'active' : ''}`}
                onClick={() => setInputMode('text')}
              >
                Paste Text
              </button>
            </div>

            {inputMode === 'file' ? (
              <div
                className={`upload-zone ${isDragging ? 'dragging' : ''}`}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".txt,.text,.md,.csv"
                  onChange={handleFileSelect}
                  className="hidden-input"
                />
                <div className="upload-content">
                  <div className="upload-icon-container">
                    <div className="upload-icon-ring" />
                    <div className="upload-icon">
                      <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                        <polyline points="17 8 12 3 7 8" />
                        <line x1="12" y1="3" x2="12" y2="15" />
                      </svg>
                    </div>
                  </div>
                  <h3 className="upload-title">Drop your file here</h3>
                  <p className="upload-hint">or <span>browse</span> to choose a file</p>
                  <div className="supported-formats">
                    <span className="format-tag">TXT</span>
                    <span className="format-tag">MD</span>
                    <span className="format-tag">CSV</span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="text-input-container">
                <textarea
                  className="text-input"
                  placeholder="Paste your text here...&#10;&#10;Example:&#10;Customer John Smith called about his order. His email is john.smith@email.com and his card ending in 4532-1234-5678-9012 was declined."
                  value={directText}
                  onChange={(e) => setDirectText(e.target.value)}
                />
                <div className="text-input-footer">
                  <span className="char-count">{directText.length.toLocaleString()} characters</span>
                  <button 
                    className="btn btn-primary"
                    onClick={processText}
                    disabled={!directText.trim()}
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                    </svg>
                    Redact PII
                  </button>
                </div>
              </div>
            )}

            {error && (
              <div style={{ marginTop: 16, color: 'var(--color-error)', fontSize: 14 }}>
                {error}
              </div>
            )}

            <div className="features-grid">
              <div className="feature-card">
                <div className="feature-icon">💳</div>
                <h4 className="feature-title">Financial Data</h4>
                <p className="feature-desc">Credit cards, bank accounts, and other financial identifiers.</p>
              </div>
              <div className="feature-card">
                <div className="feature-icon">👤</div>
                <h4 className="feature-title">Personal Info</h4>
                <p className="feature-desc">Names, SSNs, dates of birth, and government IDs.</p>
              </div>
              <div className="feature-card">
                <div className="feature-icon">📱</div>
                <h4 className="feature-title">Contact Details</h4>
                <p className="feature-desc">Emails, phone numbers, addresses, and IP addresses.</p>
              </div>
            </div>
          </div>
        )}

        {/* Processing State */}
        {appState === 'processing' && (
          <div className="processing-container">
            <div className="processing-visual">
              <div className="processing-ring" />
              <div className="processing-ring-active" />
              <div className="processing-inner">🔍</div>
            </div>
            <h2 className="processing-title">Scanning for PII...</h2>
            <p className="processing-subtitle">
              Claude is analyzing your document for sensitive information
            </p>
          </div>
        )}

        {/* Error State */}
        {appState === 'error' && (
          <div className="error-container">
            <div className="error-card">
              <div className="error-icon">⚠️</div>
              <h2 className="error-title">Something went wrong</h2>
              <p className="error-message">{error || 'An unexpected error occurred.'}</p>
              <button className="btn btn-primary" onClick={handleReset}>
                Try Again
              </button>
            </div>
          </div>
        )}

        {/* Complete State */}
        {appState === 'complete' && result && (
          <div className="complete-container">
            <div className="complete-header">
              <div className="complete-title-section">
                <div className="complete-badge">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                  Redaction Complete
                </div>
                <h1 className="complete-title">{result.filename}</h1>
                <div className="complete-meta">
                  <div className="meta-item">
                    <span>🔐</span>
                    {totalPIICount} items redacted
                  </div>
                  <div className="meta-item">
                    <span>📄</span>
                    {result.original_text.length.toLocaleString()} characters
                  </div>
                </div>
              </div>
              <div className="complete-actions">
                <button className="btn btn-secondary" onClick={() => handleCopy(result.redacted_text)}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                  </svg>
                  Copy
                </button>
                <button className="btn btn-primary" onClick={handleDownload}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                    <polyline points="7 10 12 15 17 10" />
                    <line x1="12" y1="15" x2="12" y2="3" />
                  </svg>
                  Download
                </button>
              </div>
            </div>

            <div className="results-layout">
              <div className="text-panel">
                <div className="text-panel-header">
                  <div className="view-toggle">
                    <button 
                      className={`view-toggle-btn ${!showOriginal ? 'active' : ''}`}
                      onClick={() => setShowOriginal(false)}
                    >
                      Redacted
                    </button>
                    <button 
                      className={`view-toggle-btn ${showOriginal ? 'active' : ''}`}
                      onClick={() => setShowOriginal(true)}
                    >
                      Original
                    </button>
                  </div>
                  <div className="panel-actions">
                    <button 
                      className="icon-btn"
                      title="Toggle highlight"
                      onClick={() => setHighlightPII(!highlightPII)}
                      style={{ color: highlightPII ? 'var(--color-accent)' : undefined }}
                    >
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M12 2L2 7l10 5 10-5-10-5z" />
                        <path d="M2 17l10 5 10-5" />
                        <path d="M2 12l10 5 10-5" />
                      </svg>
                    </button>
                    <button 
                      className="icon-btn" 
                      title="Copy"
                      onClick={() => handleCopy(showOriginal ? result.original_text : result.redacted_text)}
                    >
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                        <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                      </svg>
                    </button>
                  </div>
                </div>
                <div className="text-panel-content">
                  {showOriginal ? (
                    <pre className="text-content">{result.original_text}</pre>
                  ) : (
                    renderHighlightedText(result.redacted_text, result.pii_found)
                  )}
                </div>
              </div>

              <div className="info-panel">
                <div className="info-card">
                  <div className="stats-highlight">
                    <div className="stats-number">{totalPIICount}</div>
                    <div className="stats-label">PII Items Redacted</div>
                  </div>
                  
                  {Object.keys(result.summary).length > 0 && (
                    <div className="pii-category-list">
                      {Object.entries(result.summary).map(([key, data]) => (
                        <div key={key} className="pii-category-item">
                          <div className="pii-category-info">
                            <span className="pii-category-icon">{data.icon}</span>
                            <span className="pii-category-label">{data.label}</span>
                          </div>
                          <span className="pii-category-count">{data.count}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {result.pii_found.length > 0 && (
                  <div className="info-card">
                    <h3 className="info-card-title">Redacted Items</h3>
                    <div style={{ maxHeight: 300, overflowY: 'auto' }}>
                      {result.pii_found.map((item, idx) => (
                        <div 
                          key={idx} 
                          style={{
                            padding: '12px 14px',
                            background: 'var(--color-surface-elevated)',
                            borderRadius: 'var(--radius-sm)',
                            marginBottom: 8,
                            fontSize: 13
                          }}
                        >
                          <div style={{ 
                            display: 'flex', 
                            justifyContent: 'space-between',
                            marginBottom: 6
                          }}>
                            <span style={{ color: 'var(--color-accent)' }}>
                              {item.replacement}
                            </span>
                          </div>
                          <div style={{ 
                            color: 'var(--color-text-tertiary)',
                            fontFamily: 'var(--font-mono)',
                            wordBreak: 'break-all'
                          }}>
                            {item.original}
                          </div>
                          {item.context && (
                            <div style={{ 
                              color: 'var(--color-text-tertiary)',
                              fontSize: 12,
                              marginTop: 6,
                              fontStyle: 'italic'
                            }}>
                              {item.context}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </main>

      <div className={`toast ${copied ? 'visible' : ''}`}>
        <span className="toast-icon">✓</span>
        <span className="toast-text">Copied to clipboard</span>
      </div>
    </div>
  );
};

export default Redact;
