import { Link } from 'react-router-dom';
import { ArrowLeft, LifeBuoy, Search } from 'lucide-react';

export function NotFoundPage() {
  return (
    <div className="page">
      <div className="card mx-auto mt-10 flex max-w-lg flex-col items-center px-6 py-12 text-center sm:mt-16 sm:px-10 sm:py-14">
        <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-2xl border border-coral/20 bg-coral-soft text-coral">
          <LifeBuoy size={26} strokeWidth={1.7} />
        </div>
        <div className="page-eyebrow mb-2">Error 404</div>
        <h1 className="text-[26px] font-bold tracking-[-0.035em] text-text sm:text-[30px]">
          This page <span className="serif-accent font-normal text-accent">drifted off course.</span>
        </h1>
        <p className="mt-3 max-w-[42ch] text-[13.5px] leading-relaxed text-muted">
          The page you were looking for does not exist, or it moved. Head back to your dashboard, or press <span className="kbd">⌘</span> <span className="kbd">K</span> to search everything in your workspace.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
          <Link to="/" className="btn btn-primary">
            <ArrowLeft size={15} /> Back to dashboard
          </Link>
          <Link to="/tasks" className="btn btn-secondary">
            <Search size={15} /> Open tasks
          </Link>
        </div>
      </div>
    </div>
  );
}
