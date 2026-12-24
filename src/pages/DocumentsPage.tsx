import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Download,
  FileText,
  Info,
  ListChecks,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { AiStatus, DocumentRecord, Task } from '../../shared/types';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { PageHeader } from '../components/ui/PageHeader';
import { useToast } from '../context/ToastContext';
import { api } from '../lib/api';
import { formatLocalDateTime } from '../lib/dates';
import { cn, errorMessage } from '../lib/format';

const SUPPORTED = ['pdf', 'docx', 'txt', 'md', 'markdown', 'csv', 'json'];
const MAX_BYTES = 10 * 1024 * 1024;

function extOf(name: string): string {
  const idx = name.lastIndexOf('.');
  return idx >= 0 ? name.slice(idx + 1).toLowerCase() : '';
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function fileTone(ext: string): { tile: string; label: string } {
  if (ext === 'pdf') return { tile: 'icon-tile-coral', label: 'PDF' };
  if (ext === 'docx') return { tile: 'icon-tile-info', label: 'DOCX' };
  if (ext === 'md' || ext === 'markdown') return { tile: 'icon-tile-accent', label: 'MD' };
  if (ext === 'csv' || ext === 'json') return { tile: 'icon-tile-warning', label: ext.toUpperCase() };
  return { tile: '', label: ext.toUpperCase() || 'TXT' };
}

function DetailSkeleton() {
  return (
    <div className="card overflow-hidden p-5 sm:p-6">
      <div className="flex items-start gap-4">
        <div className="skeleton h-12 w-12 rounded-xl" />
        <div className="flex-1 space-y-2.5">
          <div className="skeleton h-5 w-2/3" />
          <div className="skeleton h-3 w-1/2" />
        </div>
      </div>
      <div className="mt-6 space-y-3">
        <div className="skeleton h-4 w-28" />
        <div className="skeleton h-3.5 w-full" />
        <div className="skeleton h-3.5 w-[88%]" />
        <div className="skeleton h-3.5 w-[68%]" />
      </div>
      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <div className="skeleton h-[170px] rounded-xl" />
        <div className="skeleton h-[170px] rounded-xl" />
      </div>
      <div className="skeleton mt-6 h-[260px] rounded-xl" />
    </div>
  );
}

export function DocumentsPage() {
  const { toast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const [docs, setDocs] = useState<DocumentRecord[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [ai, setAi] = useState<AiStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [listSearch, setListSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedDoc, setSelectedDoc] = useState<DocumentRecord | null>(null);
  const [docLoading, setDocLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [actionBusy, setActionBusy] = useState<number | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const handledDeepLink = useRef('');
  const requestRef = useRef(0);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [docsRes, tasksRes, statusRes] = await Promise.all([
        api.get<{ documents: DocumentRecord[] }>('/documents'),
        api.get<{ tasks: Task[] }>('/tasks'),
        api.get<{ ai: AiStatus }>('/ai/status'),
      ]);
      setDocs(docsRes.documents);
      setTasks(tasksRes.tasks);
      setAi(statusRes.ai);
      setError('');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const loadDoc = useCallback(
    async (id: string) => {
      requestRef.current += 1;
      const requestId = requestRef.current;
      setSelectedId(id);
      setDocLoading(true);
      setSelectedDoc(null);
      try {
        const res = await api.get<{ document: DocumentRecord }>(`/documents/${id}`);
        if (requestRef.current !== requestId) return;
        setSelectedDoc(res.document);
      } catch (err) {
        if (requestRef.current !== requestId) return;
        toast(errorMessage(err), 'error');
        setSelectedId(null);
      } finally {
        if (requestRef.current === requestId) setDocLoading(false);
      }
    },
    [toast],
  );

  // Deep links and desktop auto-selection.
  useEffect(() => {
    if (loading) return;
    const docId = searchParams.get('doc');
    if (docId) {
      if (handledDeepLink.current === docId) return;
      handledDeepLink.current = docId;
      if (docs.some((d) => d.id === docId)) {
        void loadDoc(docId);
      } else {
        toast('That document could not be found. It may have been deleted.', 'error');
      }
      const next = new URLSearchParams(searchParams);
      next.delete('doc');
      setSearchParams(next, { replace: true });
      return;
    }
    handledDeepLink.current = '';
    if (!selectedId && docs.length > 0 && window.matchMedia('(min-width: 1024px)').matches) {
      void loadDoc(docs[0].id);
    }
  }, [loading, docs, searchParams, setSearchParams, selectedId, loadDoc, toast]);

  const filteredDocs = useMemo(() => {
    const q = listSearch.trim().toLowerCase();
    if (!q) return docs;
    return docs.filter((d) => d.originalName.toLowerCase().includes(q) || (d.summary ?? '').toLowerCase().includes(q));
  }, [docs, listSearch]);

  const createdBySource = useMemo(() => {
    const map = new Map<string, Task>();
    for (const t of tasks) {
      if (t.source.startsWith('document:')) map.set(t.source, t);
    }
    return map;
  }, [tasks]);

  const uploadFile = async (file: File) => {
    setUploadError('');
    const ext = extOf(file.name);
    if (!SUPPORTED.includes(ext)) {
      setUploadError(`Unsupported file type “.${ext || '?'}”. Upload a PDF, DOCX, TXT, Markdown, CSV or JSON file.`);
      return;
    }
    if (file.size > MAX_BYTES) {
      setUploadError('This file is larger than 10 MB. Choose a smaller document.');
      return;
    }
    if (file.size === 0) {
      setUploadError('This file is empty. Choose a document with content.');
      return;
    }
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await api.upload<{ document: DocumentRecord }>('/documents', formData);
      requestRef.current += 1;
      setDocs((prev) => [res.document, ...prev]);
      setSelectedId(res.document.id);
      setSelectedDoc(res.document);
      setDocLoading(false);
      toast('Document processed. Summary, key points and action items are ready to review.', 'success');
    } catch (err) {
      const message = errorMessage(err);
      setUploadError(message);
      toast(message, 'error');
    } finally {
      setUploading(false);
    }
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragOver(false);
    if (uploading) return;
    const file = event.dataTransfer.files?.[0];
    if (file) void uploadFile(file);
  };

  const onDropzoneKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (!uploading) fileInputRef.current?.click();
    }
  };

  const backToList = () => {
    requestRef.current += 1;
    setSelectedId(null);
    setSelectedDoc(null);
    setDocLoading(false);
  };

  const analyze = async () => {
    if (!selectedDoc) return;
    if (!ai?.configured) {
      toast('No AI model is configured. Add one in Settings → AI setup to analyze documents with AI.', 'info');
      return;
    }
    if (!selectedDoc.textContent.trim()) {
      toast('This document has no extractable text to analyze.', 'error');
      return;
    }
    setAnalyzing(true);
    try {
      const res = await api.post<{ document: DocumentRecord }>(`/documents/${selectedDoc.id}/analyze`);
      setSelectedDoc(res.document);
      setDocs((prev) =>
        prev.map((d) =>
          d.id === res.document.id
            ? { ...d, summary: res.document.summary, keyPoints: res.document.keyPoints, actionItems: res.document.actionItems, analysisMode: res.document.analysisMode }
            : d,
        ),
      );
      toast(`AI analysis complete with ${ai.model}. Summary, key points and action items were updated.`, 'success');
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setAnalyzing(false);
    }
  };

  const createTaskFromAction = async (docId: string, index: number) => {
    if (actionBusy !== null) return;
    setActionBusy(index);
    try {
      const res = await api.post<{ task: Task; alreadyCreated: boolean }>(`/documents/${docId}/actions/${index}/task`);
      if (!res.alreadyCreated) {
        setTasks((prev) => (prev.some((t) => t.id === res.task.id) ? prev : [res.task, ...prev]));
        toast(`Task created: “${res.task.title}”.`, 'success');
        window.dispatchEvent(new Event('lifeline:notifications-changed'));
      } else {
        toast('This action item is already in your tasks.', 'info');
      }
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setActionBusy(null);
    }
  };

  const downloadText = () => {
    if (!selectedDoc?.textContent) return;
    const blob = new Blob([selectedDoc.textContent], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${selectedDoc.originalName.replace(/\.[^.]+$/, '') || 'document'}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast('Extracted text downloaded.', 'success');
  };

  const deleteDoc = async () => {
    if (!selectedId) return;
    setDeleting(true);
    try {
      await api.delete(`/documents/${selectedId}`);
      setDocs((prev) => prev.filter((d) => d.id !== selectedId));
      requestRef.current += 1;
      setSelectedId(null);
      setSelectedDoc(null);
      setDeleteOpen(false);
      toast('Document deleted.', 'success');
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setDeleting(false);
    }
  };

  if (loading) {
    return (
      <div className="page">
        <div className="mb-7 space-y-3">
          <div className="skeleton h-3 w-32" />
          <div className="skeleton h-9 w-48" />
          <div className="skeleton h-4 w-[430px] max-w-full" />
        </div>
        <div className="grid gap-5 lg:grid-cols-[340px_minmax(0,1fr)]">
          <div className="skeleton h-[520px] w-full rounded-[20px]" />
          <div className="skeleton h-[520px] w-full rounded-[20px]" />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="page">
        <div className="card mx-auto mt-16 max-w-md p-7 text-center">
          <div className="icon-tile icon-tile-danger mx-auto mb-4">
            <AlertTriangle size={19} />
          </div>
          <h1 className="text-[18px] font-bold text-text">Could not load your documents</h1>
          <p className="mt-2 text-[13px] leading-relaxed text-muted">{error}</p>
          <button type="button" className="btn btn-primary mt-5" onClick={() => void load()}>
            <RefreshCw size={15} /> Try again
          </button>
        </div>
      </div>
    );
  }

  const hasSelection = selectedId !== null;
  const text = selectedDoc?.textContent ?? '';
  const wordCount = text.trim() ? text.trim().split(/\s+/).length : 0;

  return (
    <div className="page">
      <PageHeader
        eyebrow="Workspace · Documents"
        title="Documents"
        description="Upload a brief, report or set of notes. LIFELINE extracts the text, pulls out key points and action items, and lets you turn findings into tasks."
        actions={
          <button type="button" className="btn btn-primary" onClick={() => fileInputRef.current?.click()} disabled={uploading}>
            {uploading ? <Loader2 size={16} className="spin" /> : <Upload size={16} />}
            {uploading ? 'Processing…' : 'Upload document'}
          </button>
        }
      />

      <div className="grid items-start gap-5 lg:grid-cols-[340px_minmax(0,1fr)] xl:grid-cols-[370px_minmax(0,1fr)]">
        {/* List + upload */}
        <aside
          className={cn(
            'card flex flex-col overflow-hidden lg:sticky lg:top-[84px] lg:max-h-[calc(100vh-112px)]',
            hasSelection && 'hidden lg:flex',
          )}
          aria-label="Document library"
        >
          <div className="space-y-3 border-b border-line p-4">
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.docx,.txt,.md,.markdown,.csv,.json"
              className="sr-only"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (file) void uploadFile(file);
              }}
              aria-label="Choose a document to upload"
            />
            <div
              role="button"
              tabIndex={0}
              onClick={() => {
                if (!uploading) fileInputRef.current?.click();
              }}
              onKeyDown={onDropzoneKey}
              onDragOver={(event) => {
                event.preventDefault();
                if (!uploading) setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={onDrop}
              aria-label="Upload a document by clicking or dropping a file"
              aria-busy={uploading}
              className={cn(
                'rounded-xl border border-dashed px-4 py-5 text-center transition',
                uploading ? 'cursor-wait border-accent-border bg-accent-soft/50' : 'cursor-pointer hover:bg-surface2',
                dragOver ? 'border-accent bg-accent-soft' : 'border-line-strong bg-surface2/50',
              )}
            >
              <div className="mx-auto mb-2.5 flex h-10 w-10 items-center justify-center rounded-xl border border-line bg-surface text-muted">
                {uploading ? <Loader2 size={18} className="spin text-accent" /> : <Upload size={18} />}
              </div>
              <p className="text-[12.5px] font-bold text-text">{uploading ? 'Extracting text…' : dragOver ? 'Drop to upload' : 'Upload a document'}</p>
              <p className="mt-1 text-[11px] leading-relaxed text-muted">
                {uploading ? 'Reading the file and looking for key information.' : 'Drop a file here or click to browse. PDF, DOCX, TXT, MD, CSV or JSON · up to 10 MB.'}
              </p>
            </div>
            {uploadError && (
              <div className="flex items-start gap-2 rounded-xl border border-danger/25 bg-danger-soft px-3 py-2.5 text-[11.5px] leading-relaxed text-danger" role="alert">
                <AlertTriangle size={13} className="mt-0.5 shrink-0" />
                <span className="flex-1">{uploadError}</span>
                <button type="button" onClick={() => setUploadError('')} className="shrink-0 rounded p-0.5 hover:bg-danger/10" aria-label="Dismiss upload error">
                  <X size={12} />
                </button>
              </div>
            )}
            {docs.length > 0 && (
              <div className="relative">
                <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
                <input
                  type="text"
                  value={listSearch}
                  onChange={(event) => setListSearch(event.target.value)}
                  placeholder="Search documents…"
                  className="input !h-[36px] !pl-9 !pr-8 !text-[12px]"
                  aria-label="Search documents"
                />
                {listSearch && (
                  <button type="button" onClick={() => setListSearch('')} className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-faint hover:bg-surface3 hover:text-text" aria-label="Clear document search">
                    <X size={12} />
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto p-2">
            {docs.length === 0 ? (
              <div className="px-4 py-9 text-center">
                <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl border border-line bg-surface2 text-muted">
                  <FileText size={18} />
                </div>
                <p className="text-[13px] font-semibold text-text">No documents yet</p>
                <p className="mt-1 text-[11.5px] leading-relaxed text-muted">Upload your first document to extract its text and turn it into useful actions.</p>
              </div>
            ) : filteredDocs.length === 0 ? (
              <div className="px-4 py-9 text-center">
                <p className="text-[13px] font-semibold text-text">No documents match “{listSearch.trim()}”</p>
                <button type="button" className="btn btn-ghost btn-sm mt-2" onClick={() => setListSearch('')}>
                  Clear search
                </button>
              </div>
            ) : (
              <ul className="space-y-1">
                {filteredDocs.map((doc) => {
                  const ext = extOf(doc.originalName);
                  const tone = fileTone(ext);
                  const active = doc.id === selectedId;
                  return (
                    <li key={doc.id}>
                      <button
                        type="button"
                        onClick={() => void loadDoc(doc.id)}
                        className={cn(
                          'flex w-full items-start gap-3 rounded-xl border px-3 py-3 text-left transition',
                          active ? 'border-accent-border bg-accent-soft/55' : 'border-transparent hover:border-line hover:bg-surface2',
                        )}
                      >
                        <span className={cn('icon-tile !h-9 !w-9 !rounded-[10px]', tone.tile)}>
                          <FileText size={16} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className={cn('block truncate text-[12.5px] font-bold', active ? 'text-text' : 'text-text2')}>{doc.originalName}</span>
                          <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10.5px] text-muted">
                            <span>{tone.label}</span>
                            <span>·</span>
                            <span>{formatBytes(doc.size)}</span>
                            <span>·</span>
                            <span>{formatLocalDateTime(doc.createdAt)}</span>
                          </span>
                          <span className="mt-1.5 flex items-center gap-1.5">
                            {doc.analysisMode === 'ai' ? <span className="badge badge-accent !h-[19px] !px-1.5 !text-[9.5px]">AI analysis</span> : <span className="badge badge-neutral !h-[19px] !px-1.5 !text-[9.5px]">Local extraction</span>}
                            {doc.summary && <span className="truncate text-[10.5px] text-faint">{doc.summary}</span>}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
          <div className="border-t border-line px-4 py-3 text-[10.5px] leading-relaxed text-muted">
            Scanned or image-only PDFs have no text layer. LIFELINE will tell you when a file cannot be read.
          </div>
        </aside>

        {/* Detail */}
        <section className={cn('min-w-0', !hasSelection && 'hidden lg:block')} aria-label="Document details">
          {!hasSelection && !docLoading ? (
            <div className="card flex min-h-[520px] flex-col items-center justify-center p-8 text-center">
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-line bg-surface2 text-muted">
                <FileText size={24} strokeWidth={1.7} />
              </div>
              <h2 className="text-[17px] font-bold tracking-[-0.02em] text-text">Turn documents into next steps</h2>
              <p className="mt-2 max-w-[46ch] text-[13px] leading-relaxed text-muted">
                Upload a PDF, DOCX, text or Markdown file. LIFELINE extracts the text, finds key information and suggests action items you can add to your task list with one click.
              </p>
              <button type="button" className="btn btn-primary mt-5" onClick={() => fileInputRef.current?.click()} disabled={uploading}>
                <Upload size={16} /> Upload a document
              </button>
              <p className="mt-3 text-[11px] text-faint">Supported: PDF, DOCX, TXT, MD, CSV, JSON · 10 MB max</p>
            </div>
          ) : docLoading || !selectedDoc ? (
            <DetailSkeleton />
          ) : (
            <div className="card overflow-hidden">
              <div className="border-b border-line p-4 sm:p-5">
                <button type="button" onClick={backToList} className="btn btn-ghost btn-sm -ml-2 mb-3 lg:hidden">
                  <ArrowLeft size={15} /> All documents
                </button>
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex min-w-0 items-start gap-3.5">
                    <span className={cn('icon-tile !h-12 !w-12 !rounded-xl', fileTone(extOf(selectedDoc.originalName)).tile)}>
                      <FileText size={22} />
                    </span>
                    <div className="min-w-0">
                      <h2 className="break-words text-[18px] font-bold leading-snug tracking-[-0.025em] text-text">{selectedDoc.originalName}</h2>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11.5px] text-muted">
                        <span>{fileTone(extOf(selectedDoc.originalName)).label}</span>
                        <span>·</span>
                        <span>{formatBytes(selectedDoc.size)}</span>
                        <span>·</span>
                        <span>Uploaded {formatLocalDateTime(selectedDoc.createdAt)}</span>
                      </div>
                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                        <span className="badge badge-success">
                          <CheckCircle2 size={11} /> Processed
                        </span>
                        {selectedDoc.analysisMode === 'ai' ? (
                          <span className="badge badge-accent">
                            <Sparkles size={11} /> AI analysis
                          </span>
                        ) : (
                          <span className="badge badge-neutral">Local extraction</span>
                        )}
                        {text.trim() && <span className="text-[10.5px] text-muted">{wordCount.toLocaleString()} words extracted</span>}
                      </div>
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => void analyze()} disabled={analyzing || !text.trim()}>
                      {analyzing ? <Loader2 size={13} className="spin" /> : <Sparkles size={13} />}
                      {analyzing ? 'Analyzing…' : ai?.configured ? (selectedDoc.analysisMode === 'ai' ? 'Re-analyze with AI' : 'Analyze with AI') : 'Analyze with AI'}
                    </button>
                    <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={downloadText} disabled={!text.trim()} title="Download extracted text" aria-label="Download extracted text">
                      <Download size={15} />
                    </button>
                    <button type="button" className="btn btn-ghost btn-icon btn-sm hover:!bg-danger-soft hover:!text-danger" onClick={() => setDeleteOpen(true)} title="Delete document" aria-label="Delete document">
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              </div>

              <div className="space-y-5 p-4 sm:p-5">
                {!ai?.configured && (
                  <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-line bg-surface2/70 px-3.5 py-3">
                    <div className="flex items-start gap-2.5 text-[12px] leading-relaxed text-muted">
                      <Info size={14} className="mt-0.5 shrink-0" />
                      <span>
                        <strong className="font-semibold text-text2">AI analysis is off.</strong> Local extraction finds a summary, key points and action items using simple rules. Connect a model for deeper understanding.
                      </span>
                    </div>
                    <Link to="/settings#ai" className="btn btn-secondary btn-sm shrink-0">
                      AI setup
                    </Link>
                  </div>
                )}
                {ai?.configured && selectedDoc.analysisMode === 'local' && (
                  <div className="flex items-start gap-2.5 rounded-xl border border-accent-border bg-accent-soft/50 px-3.5 py-3 text-[12px] leading-relaxed text-text2">
                    <Sparkles size={14} className="mt-0.5 shrink-0 text-accent" />
                    <span>
                      <strong className="font-semibold text-text">AI analysis is available with {ai.model}.</strong> Use “Analyze with AI” for a deeper summary, stronger key points and cleaner action items.
                    </span>
                  </div>
                )}
                {selectedDoc.extractionNote && (
                  <div className="flex items-start gap-2.5 rounded-xl border border-warning/25 bg-warning-soft px-3.5 py-3 text-[12px] leading-relaxed text-warning">
                    <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                    <span>{selectedDoc.extractionNote}</span>
                  </div>
                )}
                {analyzing && (
                  <div className="flex items-center gap-2.5 rounded-xl border border-accent-border bg-accent-soft/50 px-3.5 py-3 text-[12px] font-semibold text-accent">
                    <Loader2 size={14} className="spin" /> Asking {ai?.model} to analyze this document…
                  </div>
                )}

                {/* Summary */}
                <section aria-labelledby="doc-summary-title">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <h3 id="doc-summary-title" className="section-title">Summary</h3>
                    <span className={cn('badge', selectedDoc.analysisMode === 'ai' ? 'badge-accent' : 'badge-neutral')}>
                      {selectedDoc.analysisMode === 'ai' ? 'AI summary' : 'Local extract'}
                    </span>
                  </div>
                  <p className="rounded-xl border border-line bg-surface2/55 px-4 py-3.5 text-[13px] leading-[1.75] text-text2">
                    {selectedDoc.summary || (text.trim() ? 'No summary is available yet. Use Analyze with AI for a deeper read.' : 'No text could be extracted from this document, so there is no summary.')}
                  </p>
                </section>

                <div className="grid gap-4 md:grid-cols-2">
                  {/* Key information */}
                  <section className="rounded-xl border border-line bg-surface2/40 p-4" aria-labelledby="doc-key-title">
                    <div className="flex items-center justify-between gap-2">
                      <h3 id="doc-key-title" className="section-title">Key information</h3>
                      <span className="badge badge-neutral">{selectedDoc.keyPoints.length}</span>
                    </div>
                    {selectedDoc.keyPoints.length === 0 ? (
                      <p className="mt-3 text-[12px] leading-relaxed text-muted">No key points were detected. Try AI analysis for a closer read.</p>
                    ) : (
                      <ul className="mt-3 space-y-2.5">
                        {selectedDoc.keyPoints.map((point, index) => (
                          <li key={index} className="flex items-start gap-2.5 text-[12px] leading-relaxed text-text2">
                            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-info" />
                            <span>{point}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>

                  {/* Action items */}
                  <section className="rounded-xl border border-line bg-surface2/40 p-4" aria-labelledby="doc-actions-title">
                    <div className="flex items-center justify-between gap-2">
                      <h3 id="doc-actions-title" className="section-title">Action items</h3>
                      <span className="badge badge-neutral">{selectedDoc.actionItems.length}</span>
                    </div>
                    {selectedDoc.actionItems.length === 0 ? (
                      <p className="mt-3 text-[12px] leading-relaxed text-muted">No action items were found in this document.</p>
                    ) : (
                      <ul className="mt-3 space-y-2">
                        {selectedDoc.actionItems.map((item, index) => {
                          const existing = createdBySource.get(`document:${selectedDoc.id}:${index}`);
                          const busy = actionBusy === index;
                          return (
                            <li key={index} className="flex flex-col gap-2 rounded-xl border border-line bg-surface px-3 py-2.5 sm:flex-row sm:items-start sm:justify-between">
                              <div className="flex min-w-0 flex-1 items-start gap-2.5">
                                <ListChecks size={14} className="mt-0.5 shrink-0 text-accent" />
                                <span className="text-[12px] leading-relaxed text-text2">{item}</span>
                              </div>
                              {existing ? (
                                <Link
                                  to={`/tasks?task=${existing.id}`}
                                  className="inline-flex h-7 shrink-0 items-center justify-center gap-1 self-start rounded-lg border border-success/25 bg-success-soft px-2.5 text-[11px] font-bold text-success transition hover:brightness-110"
                                  title="Open the task created from this action"
                                >
                                  <Check size={12} /> In tasks
                                </Link>
                              ) : (
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm shrink-0 self-start"
                                  onClick={() => void createTaskFromAction(selectedDoc.id, index)}
                                  disabled={actionBusy !== null}
                                >
                                  {busy ? <Loader2 size={12} className="spin" /> : <Plus size={12} />} Add task
                                </button>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                    {selectedDoc.actionItems.length > 0 && (
                      <p className="mt-3 text-[10.5px] leading-relaxed text-muted">“Add task” creates a 30-minute task in the Documents category. It never duplicates an action you already added.</p>
                    )}
                  </section>
                </div>

                {/* Extracted text */}
                <section aria-labelledby="doc-text-title">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <h3 id="doc-text-title" className="section-title">Extracted text</h3>
                    {text.trim() && (
                      <span className="text-[11px] text-muted">
                        {wordCount.toLocaleString()} words · {text.length.toLocaleString()} characters
                      </span>
                    )}
                  </div>
                  {text.trim() ? (
                    <div className="max-h-[420px] overflow-y-auto rounded-xl border border-line bg-surface2/55 px-4 py-4">
                      <div className="whitespace-pre-wrap break-words text-[12.5px] leading-[1.8] text-text2">{text}</div>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-dashed border-line bg-surface2/40 px-4 py-6 text-center">
                      <p className="text-[12.5px] font-semibold text-text">No extractable text</p>
                      <p className="mx-auto mt-1 max-w-[46ch] text-[11.5px] leading-relaxed text-muted">
                        {selectedDoc.extractionNote || 'This document does not contain machine-readable text. Scanned PDFs and image-only files need OCR before upload.'}
                      </p>
                    </div>
                  )}
                </section>
              </div>
            </div>
          )}
        </section>
      </div>

      <ConfirmDialog
        open={deleteOpen}
        title="Delete this document?"
        description={`“${selectedDoc?.originalName ?? ''}” and its extracted text, summary and analysis will be removed permanently. Tasks already created from it will stay.`}
        confirmLabel="Delete document"
        loading={deleting}
        onConfirm={() => void deleteDoc()}
        onClose={() => setDeleteOpen(false)}
      />
    </div>
  );
}
