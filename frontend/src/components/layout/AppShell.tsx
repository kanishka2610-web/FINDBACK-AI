import type { ReactNode } from 'react';
import { Navbar } from './Navbar';
import { Sidebar } from './Sidebar';
import { Footer } from './Footer';
import { MobileBottomNav } from './MobileBottomNav';

interface AppShellProps {
  children: ReactNode;
  withSidebar?: boolean;
}

export function AppShell({ children, withSidebar = true }: AppShellProps) {
  return (
    <div className="pb-mobile-nav flex min-h-dvh flex-col overflow-x-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <Navbar />
      <div className="flex flex-1">
        {withSidebar && <Sidebar />}
        <main id="main-content" className="min-w-0 flex-1">
          {children}
        </main>
      </div>
      <Footer />
      <MobileBottomNav />
    </div>
  );
}
